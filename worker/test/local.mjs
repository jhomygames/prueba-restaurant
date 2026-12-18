/**
 * Prueba de extremo a extremo del Worker en local (wrangler dev).
 *
 * Necesita, levantados antes (ver worker/README.md, «Probar en local»):
 *   - Postgres + PostgREST con supabase/schema.sql y supabase/seed-demo.sql;
 *   - el Turnstile falso (test/turnstile-falso.mjs) en :8788;
 *   - `npx wrangler dev --test-scheduled` en :8787 con worker/.dev.vars.
 *
 * Escribe en la base local, nunca en Supabase real. Al final reinicia la demo
 * con el cron, que deja los datos como recién sembrados.
 *
 *   node test/local.mjs
 */

const BASE = process.env.WORKER_URL || "http://127.0.0.1:8787";
const ORIGEN = "http://localhost:5173";
const SECRETO_VAPI = process.env.VAPI_WEBHOOK_SECRET || "secreto-webhook-local";

let fallos = 0;
let n = 0;
function ok(cond, nombre, detalle) {
  n++;
  if (cond) console.log(`  ✓ ${nombre}`);
  else {
    fallos++;
    console.log(`  ✗ ${nombre}`, detalle === undefined ? "" : JSON.stringify(detalle).slice(0, 300));
  }
}

let ts = 0;
const turnstile = (accion) => `ok-${accion}-${Date.now()}-${ts++}`;

async function api(ruta, { metodo = "GET", cuerpo, token, origen = ORIGEN, cabeceras = {} } = {}) {
  const h = { ...cabeceras };
  if (origen) h.Origin = origen;
  if (token) h.Authorization = `Bearer ${token}`;
  if (cuerpo !== undefined) h["Content-Type"] = "application/json";
  const res = await fetch(BASE + ruta, { method: metodo, headers: h, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  let datos = null;
  const texto = await res.text();
  try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
  return { estado: res.status, datos, cab: res.headers };
}

const vapi = (ruta, message, secreto = SECRETO_VAPI) =>
  api(ruta, { metodo: "POST", origen: null, cuerpo: { message }, cabeceras: secreto ? { "x-vapi-secret": secreto } : {} });

function payloadJwt(t) {
  return JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString());
}

/** Próximo día con turno de cena según el horario sembrado. */
async function proximaFechaAbierta(token) {
  const { datos } = await api("/api/settings/turnos", { token });
  const cena = datos.turnos.find((t) => t.nombre === "cena" && t.activo);
  for (let i = 1; i < 10; i++) {
    const d = new Date(Date.now() + i * 86400000);
    const dia = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
    if (cena.dias.includes(dia)) return { fecha: d.toISOString().slice(0, 10), hora: cena.horaInicio };
  }
  throw new Error("sin día abierto");
}

console.log("\nSalud");
{
  const r = await fetch(`${BASE}/health?comprobar=1`);
  const d = await r.json();
  ok(r.status === 200 && d.supabaseResponde === "ok", "/health?comprobar=1 → Supabase responde", d);
  ok(!JSON.stringify(d).includes("eyJ") && !JSON.stringify(d).includes("sb_secret"), "/health no devuelve claves");
  const sin = await (await fetch(`${BASE}/health`)).json();
  ok(!("supabaseResponde" in sin), "/health sin ?comprobar no toca Supabase");
}

console.log("\nCORS");
{
  let r = await fetch(BASE + "/api/tables", { method: "OPTIONS", headers: { Origin: ORIGEN, "Access-Control-Request-Method": "GET" } });
  ok(r.status === 204 && r.headers.get("access-control-allow-origin") === ORIGEN, "preflight de un origen permitido → 204 con su origen");
  ok(!r.headers.get("access-control-allow-credentials"), "sin Access-Control-Allow-Credentials");
  r = await fetch(BASE + "/api/tables", { method: "OPTIONS", headers: { Origin: "https://malvada.example", "Access-Control-Request-Method": "GET" } });
  ok(r.status === 403 && !r.headers.get("access-control-allow-origin"), "preflight de otro origen → 403 sin cabeceras CORS");
  let a = await api("/api/tables", { origen: null });
  ok(a.estado === 403 && a.datos.error === "origen_no_permitido", "petición sin Origin → 403");
  a = await api("/api/tables", { origen: "https://malvada.example" });
  ok(a.estado === 403, "petición desde otro origen → 403");
  a = await api("/api/tables", { origen: "http://localhost:5173.malvada.example" });
  ok(a.estado === 403, "origen parecido pero no idéntico → 403");
}

console.log("\nSesión de demo");
let token;
{
  let a = await api("/api/demo/sesion", { metodo: "POST", cuerpo: {} });
  ok(a.estado === 403 && a.datos.error === "turnstile_falta", "sin Turnstile → 403", a.datos);
  a = await api("/api/demo/sesion", { metodo: "POST", cuerpo: { turnstileToken: "malo" } });
  ok(a.estado === 403 && a.datos.error === "turnstile_invalido", "Turnstile inválido → 403", a.datos);
  const t = turnstile("sesion");
  a = await api("/api/demo/sesion", { metodo: "POST", cuerpo: { turnstileToken: t } });
  ok(a.estado === 200 && a.datos.token && a.datos.restaurant.slug === "bomakafe", "Turnstile válido → token de Bomakafe", a.datos);
  ok(a.cab.get("access-control-allow-origin") === ORIGEN, "la respuesta lleva CORS de su origen");
  ok(!a.cab.get("set-cookie"), "no se usan cookies");
  token = a.datos.token;
  a = await api("/api/demo/sesion", { metodo: "POST", cuerpo: { turnstileToken: t } });
  ok(a.estado === 403, "el mismo token de Turnstile no vale dos veces", a.datos);
  a = await api("/api/auth/login", { metodo: "POST", cuerpo: { email: "demo@cira.example", password: "cira-demo" } });
  ok(a.estado === 410, "login con contraseña → 410 en la demo");
}

console.log("\nAPI del panel");
{
  let a = await api("/api/tables");
  ok(a.estado === 401, "sin token → 401");
  a = await api("/api/tables", { token: token.slice(0, -3) + "AAA" });
  ok(a.estado === 401, "token manipulado → 401");
  a = await api("/api/tables", { token });
  ok(a.estado === 200 && Array.isArray(a.datos) && a.datos.length === 15, "15 mesas del plano sembrado", a.datos?.length);
  a = await api("/api/auth/me", { token });
  ok(a.estado === 200 && a.datos.restaurant.nombre === "Bomakafe", "/api/auth/me");
  for (const ruta of ["/api/floors", "/api/decorations", "/api/menu", "/api/customers", "/api/reservations", "/api/info-local", "/api/mensajes", "/api/settings"]) {
    a = await api(ruta, { token });
    ok(a.estado === 200, `GET ${ruta}`, a.datos);
  }
  a = await api("/api/settings/vapi", { token, metodo: "PUT", cuerpo: { apiKey: "x" } });
  ok(a.estado === 403 && a.datos.error === "no_disponible_en_demo", "configurar Vapi → 403 en la demo", a.datos);
  a = await api("/api/settings/whatsapp/test", { token, metodo: "POST", cuerpo: {} });
  ok(a.estado === 403, "probar WhatsApp → 403 en la demo");

  const { fecha, hora } = await proximaFechaAbierta(token);
  const mesas = (await api("/api/tables", { token })).datos;
  const mesa4 = mesas.find((m) => m.seats >= 4);
  a = await api("/api/reservations", { token, metodo: "POST", cuerpo: { date: fecha, time: hora, pax: 4, customerName: "Prueba Worker", customerPhone: "600000001", tableId: mesa4.id } });
  ok(a.estado === 201 && a.datos.tableId === mesa4.id && a.datos.code, "crear reserva desde el panel en la mesa elegida", a.datos);
  const reserva = a.datos;
  a = await api("/api/reservations", { token, metodo: "POST", cuerpo: { date: fecha, time: hora, pax: 2, customerName: "Otra", customerPhone: "600000002", tableId: mesa4.id } });
  ok(a.estado === 409 && a.datos.error === "mesa_ocupada" && /Prueba Worker/.test(a.datos.mensaje), "solape en la misma mesa → 409 explicando con quién choca", a.datos);
  a = await api(`/api/reservations/${reserva.id}`, { token, metodo: "PATCH", cuerpo: { time: "04:00" } });
  ok(a.estado === 409 && a.datos.error === "fuera_de_horario", "mover a las 04:00 → fuera de horario", a.datos);
  a = await api(`/api/reservations/${reserva.id}`, { token, metodo: "PATCH", cuerpo: { status: "seated" } });
  ok(a.estado === 200 && a.datos.status === "seated", "sentar a la reserva");
  a = await api("/api/tables/999999999", { token, metodo: "PATCH", cuerpo: { name: "x" } });
  ok(a.estado === 404, "mesa inexistente → 404");
  a = await api("/api/tables", { token, metodo: "POST", cuerpo: { name: "<b>" + "x".repeat(500), seats: 999, x: 1e9 } });
  ok(a.estado === 201 && a.datos.name.length <= 40 && a.datos.seats === 20 && a.datos.x === 5000, "entradas recortadas a sus límites", a.datos);
  a = await api("/api/tables", { token, metodo: "POST", cuerpo: "no es objeto" });
  ok(a.estado === 201 || a.estado === 400, "cuerpo raro no rompe el Worker", a.estado);
  const grande = await fetch(BASE + "/api/tables", { method: "POST", headers: { Origin: ORIGEN, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: "x".repeat(40000) }) });
  ok(grande.status === 413, "cuerpo de más de 32 KB → 413", grande.status);
  a = await api("/api/menu", { token, metodo: "POST", cuerpo: { name: "Plato de prueba", price: 12.5, allergens: ["gluten", "sesamo"] } });
  ok(a.estado === 201 && a.datos.price === 12.5 && a.datos.allergens.join() === "Gluten,Sésamo", "añadir plato con alérgenos normalizados (programa la reescritura del prompt)", a.datos);
  a = await api("/api/menu", { token, metodo: "POST", cuerpo: { name: "Otro", allergens: ["kriptonita"] } });
  ok(a.estado === 400 && a.datos.error === "alergeno_no_valido", "alérgeno que no es de los 14 → 400", a.datos);
  a = await api("/api/info-local", { token, metodo: "POST", cuerpo: { question: "¿Hay parking para bicis?", answer: "Sí, en la puerta." } });
  ok(a.estado === 201 && a.datos.key === "hay_parking_para_bicis", "añadir información del local", a.datos);
}

console.log("\nVoz: estado, Turnstile, ticket y JWT de Vapi");
let ticket1;
{
  let a = await api("/api/voz/estado");
  ok(a.estado === 200 && a.datos.disponible === true, "voz disponible al empezar", a.datos);
  a = await api("/api/voz/iniciar", { metodo: "POST", cuerpo: {} });
  ok(a.estado === 403, "iniciar sin Turnstile → 403");
  a = await api("/api/voz/iniciar", { metodo: "POST", cuerpo: { turnstileToken: turnstile("voz") } });
  ok(a.estado === 200 && a.datos.token && a.datos.ticket, "iniciar con Turnstile → JWT y ticket", a.datos);
  const p = payloadJwt(a.datos.token);
  const r = p.token?.restrictions || {};
  ok(p.token.tag === "public" && r.enabled === true && r.allowTransientAssistant === false, "JWT público con restricciones y sin asistentes transitorios");
  ok(JSON.stringify(r.allowedOrigins) === JSON.stringify([ORIGEN]) && JSON.stringify(r.allowedAssistantIds) === JSON.stringify(["asistente-cira-local"]), "solo el origen que lo pidió y el asistente Cira");
  ok(p.exp - Math.floor(Date.now() / 1000) <= 120, "el JWT caduca en 2 minutos o menos");
  const { createHmac } = await import("node:crypto");
  const [h, c, f] = a.datos.token.split(".");
  ok(createHmac("sha256", "clave-privada-falsa-local").update(`${h}.${c}`).digest("base64url") === f, "firmado HS256 con la clave privada de Vapi");
  ticket1 = a.datos.ticket;
}

console.log("\nWebhooks de Vapi");
{
  const call = (id, ticket) => ({ id, assistantId: "asistente-cira-local", monitor: { controlUrl: `https://phone-call-websocket.aws-us-west-2-backend-production1.vapi.ai/${id}/control` }, assistantOverrides: ticket ? { variableValues: { ticket } } : undefined });
  let a = await vapi("/vapi/eventos", { type: "status-update", status: "in-progress", call: call("c1", ticket1) }, null);
  ok(a.estado === 401, "sin x-vapi-secret → 401");
  a = await vapi("/vapi/eventos", { type: "status-update", status: "in-progress", call: call("c1", ticket1) }, "otro");
  ok(a.estado === 401, "secreto equivocado → 401");
  const { fecha, hora } = await proximaFechaAbierta(token);
  const herr = (id, nombre = "check_availability", args = { date: fecha, time: hora, party_size: 2 }) =>
    ({ type: "tool-calls", call: { id }, toolCallList: [{ id: "t1", name: nombre, arguments: args }] });
  const resDe = (a) => JSON.parse(a.datos.results[0].result);
  a = await vapi("/vapi/tools", herr("c1"));
  ok(a.estado === 200 && /LLAMADA_NO_AUTORIZADA/.test(a.datos.results[0].result), "herramientas antes de consumir el ticket → no autorizada", a.datos);
  a = await vapi("/vapi/eventos", { type: "status-update", status: "in-progress", call: call("c1", ticket1) });
  ok(a.datos.ok === true, "status-update con ticket válido → llamada aceptada", a.datos);
  a = await vapi("/vapi/eventos", { type: "status-update", status: "in-progress", call: call("c1", ticket1) });
  ok(a.datos.ok === true, "aviso repetido de la misma llamada → idempotente");
  a = await vapi("/vapi/eventos", { type: "status-update", status: "in-progress", call: call("c2", ticket1) });
  ok(a.datos.ok === false && a.datos.motivo === "ticket_usado", "otra llamada con el mismo ticket → se cuelga", a.datos);
  a = await vapi("/vapi/eventos", { type: "status-update", status: "in-progress", call: call("c3", null) });
  ok(a.datos.ok === false && a.datos.motivo === "sin_ticket", "llamada sin ticket → se cuelga", a.datos);
  a = await vapi("/vapi/eventos", { type: "status-update", status: "in-progress", call: { ...call("c4", "inventado"), assistantId: "otro-asistente" } });
  ok(a.datos.ok === false && a.datos.motivo === "asistente_ajeno", "asistente que no es Cira → se cuelga", a.datos);
  a = await vapi("/vapi/tools", herr("c1"));
  const res = resDe(a);
  ok(a.estado === 200 && res.available === true, "check_availability en una llamada con ticket → responde agente.js", res);
  a = await vapi("/vapi/tools", herr("c1", "check_availability", { date: fecha, time: hora, party_size: 2, restaurante: "otro-local" }));
  ok(resDe(a).available === true, "un campo «restaurante» inyectado se descarta y no cambia de local", resDe(a));
  a = await vapi("/vapi/tools", herr("c1", "check_availability", { date: fecha, time: hora, party_size: 14 }));
  ok(resDe(a).ok === false, "grupo de 14 → no se reserva (lo atiende el equipo)", resDe(a));
  const mensajes = await api("/api/mensajes", { token });
  ok(mensajes.datos.some((m) => m.type === "aviso_encargado"), "el grupo grande deja un aviso al encargado en la bandeja", mensajes.datos.slice(0, 2));
  const reservar = (nombre) => vapi("/vapi/tools", herr("c1", "create_reservation", { date: fecha, time: hora, party_size: 2, customer_name: nombre, lopd_accepted: true }));
  a = await reservar("Ana Voz");
  ok(resDe(a).created === true && resDe(a).code, "create_reservation por voz → reserva creada", resDe(a));
  const codigo = resDe(a).code;
  a = await reservar("Luis Voz");
  ok(resDe(a).created === true, "segunda reserva en la misma llamada → creada", resDe(a));
  a = await reservar("Tercera Voz");
  ok(resDe(a).ok === false && resDe(a).codigo === "TOPE_HERRAMIENTA", "tercera reserva en la misma llamada → tope", resDe(a));
  a = await vapi("/vapi/tools", herr("c1", "find_reservation", { customer_name: "Ana Voz" }));
  ok(resDe(a).ok === false, "buscar reservas por nombre (datos ajenos) → rechazado", resDe(a));
  a = await vapi("/vapi/tools", herr("c1", "find_reservation", { code: codigo }));
  ok(resDe(a).found === true, "buscar por código → encontrada", resDe(a));
  const bandeja = await api("/api/mensajes", { token });
  ok(bandeja.datos.some((m) => m.type === "confirmacion"), "la confirmación queda en la bandeja de mensajes simulados");
  a = await vapi("/vapi/tools", { type: "tool-calls", call: { id: "c1" }, toolCallList: [{ id: "t2", name: "borrar_todo", arguments: {} }] });
  ok(/HERRAMIENTA_DESCONOCIDA/.test(a.datos.results[0].result), "herramienta inventada → rechazada");
  a = await vapi("/vapi/tools", { type: "tool-calls", call: { id: "c1" }, toolCallList: [{ id: "t3", name: "check_availability", arguments: "{no es json" }] });
  ok(/ARGUMENTOS_INVALIDOS/.test(a.datos.results[0].result), "argumentos que no son JSON → rechazados");
  const gastadoAntes = (await api("/api/voz/estado")).datos.minutosGastados;
  a = await vapi("/vapi/eventos", { type: "end-of-call-report", durationSeconds: 95, call: { id: "c1" } });
  ok(a.datos.ok === true, "end-of-call-report → llamada cerrada");
  const gastadoDespues = (await api("/api/voz/estado")).datos.minutosGastados;
  ok([1, 2].includes(gastadoDespues - gastadoAntes), "los 95 s cuentan en el crédito total", { gastadoAntes, gastadoDespues });
  await vapi("/vapi/eventos", { type: "end-of-call-report", durationSeconds: 95, call: { id: "c1" } });
  ok((await api("/api/voz/estado")).datos.minutosGastados === gastadoDespues, "informe final repetido → no se cuenta dos veces");
  a = await vapi("/vapi/tools", herr("c1"));
  ok(/LLAMADA_NO_AUTORIZADA/.test(a.datos.results[0].result), "herramientas tras colgar → no autorizada");
}

// Para probar concurrencia y cuota por IP, .dev.vars sube VOZ_MINUTOS_TOTAL y
// VOZ_MINUTOS_DIA: con los topes reales (10 min al día, 300 s reservados por
// llamada) solo caben dos llamadas al día y la prueba de «ocupado» dependería
// de lo gastado antes.
console.log("\nCuotas de voz");
{
  // Ya se gastó 1 llamada de esta IP (límite 3/día) y hay 0 en vuelo.
  let a = await api("/api/voz/iniciar", { metodo: "POST", cuerpo: { turnstileToken: turnstile("voz") } });
  ok(a.estado === 200, "segunda llamada del día → ticket");
  a = await api("/api/voz/iniciar", { metodo: "POST", cuerpo: { turnstileToken: turnstile("voz") } });
  ok(a.estado === 200, "tercera llamada (2 en vuelo) → ticket");
  a = await api("/api/voz/iniciar", { metodo: "POST", cuerpo: { turnstileToken: turnstile("voz") } });
  ok(a.estado === 429 && a.datos.error === "cuota_ip", "cuarta llamada de la misma IP → cuota_ip", a.datos);
  a = await api("/api/voz/iniciar", { metodo: "POST", cuerpo: { turnstileToken: turnstile("voz") }, cabeceras: { "CF-Connecting-IP": "203.0.113.9" } });
  ok(a.estado === 429 && a.datos.error === "ocupado", "otra IP con 2 llamadas en vuelo → ocupado", a.datos);
  a = await api("/api/voz/estado");
  ok(a.datos.disponible === false && a.datos.motivo === "ocupado", "el estado dice que la línea está ocupada", a.datos);
}

console.log("\nSimulador de texto");
{
  let a = await api("/api/sim/turno", { metodo: "POST", cuerpo: { mensajes: [{ role: "user", content: "hola" }] } });
  ok(a.estado === 401, "sin sesión → 401");
  a = await api("/api/sim/turno", { token, metodo: "POST", cuerpo: { mensajes: [{ role: "user", content: "hola" }] } });
  ok(a.estado === 503 || a.estado === 200, "con sesión → 503 si no hay ANTHROPIC_API_KEY, 200 si la hay", a.estado);
}

console.log("\nReinicio nocturno (cron)");
{
  const r = await fetch(BASE + "/cdn-cgi/handler/scheduled?cron=0+4+*+*+*");
  ok(r.status === 200, "cron ejecutado", r.status);
  await new Promise((res) => setTimeout(res, 1500));
  const a = await api("/api/tables", { token });
  ok(a.datos.length === 15, "tras el reinicio vuelven a ser 15 mesas", a.datos.length);
  const m = await api("/api/menu", { token });
  ok(!m.datos.some((p) => p.name === "Plato de prueba"), "el plato de prueba ha desaparecido");
}

console.log(`\n${n - fallos}/${n} comprobaciones correctas`);
process.exit(fallos ? 1 : 0);
