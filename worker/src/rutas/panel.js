/**
 * API del panel para la demo.
 *
 * Es la misma API que servía src/routes/staffApi.js en Express (mismas rutas y
 * mismas formas de JSON, para que el panel no note el cambio), sobre los
 * mismos módulos de reservas: la lógica de mesas libres, solapes, silla extra
 * y fusión vive en src/services/repo/escribir.js y no se duplica aquí.
 *
 * Diferencias por ser una demo pública:
 *   - el restaurante sale SIEMPRE del entorno (DEMO_RESTAURANTE) vía la sesión,
 *     nunca de la petición;
 *   - cada texto tiene longitud máxima y cada tabla un número máximo de filas;
 *   - nada de credenciales: la configuración de Vapi, WhatsApp e integraciones
 *     responde 403 «no disponible en la demo»;
 *   - editar carta, turnos o información del local reprograma la reescritura
 *     del prompt de Cira (30 s después de la última edición).
 */

import db from "../../../src/services/supabaseClient.js";
import escribir from "../../../src/services/repo/escribir.js";
import horario from "../../../src/services/horario.js";
import { json, error, leerJson } from "../http.js";

const MESAS = "mesas";
const RESERVAS = "reservas";
const CLIENTES = "clientes";
const CARTA = "carta";
const PLANTAS = "plantas";
const DECORACIONES = "decoraciones";
const TURNOS = "turnos";
const INFO = "info_local";
const BANDEJA = "mensajes_simulados";

// Topes por restaurante: en una demo pública cualquiera puede pulsar «añadir»
// mil veces. El reinicio nocturno lo arregla, pero hasta entonces el plano
// tiene que seguir siendo usable para el siguiente visitante.
const MAXIMOS = { [MESAS]: 60, [DECORACIONES]: 80, [PLANTAS]: 6, [CARTA]: 150, [INFO]: 40 };

const MESA_ESTADO_ES = { free: "Libre", reserved: "Reservada", occupied: "Ocupada", out_of_service: "Fuera de servicio" };
const MESA_ESTADO_EN = Object.fromEntries(Object.entries(MESA_ESTADO_ES).map(([en, es]) => [es, en]));
const RES_ESTADOS = ["pending", "confirmed", "seated", "completed", "cancelled"];
const FORMAS = ["square", "round", "rectangle", "rect", "oval", "bar"];
const TURNOS_VALIDOS = ["comida", "cena"];

// Los 14 alérgenos oficiales, con la grafía exacta que exige el CHECK de
// supabase/schema.sql. Se acepta cualquier mayúscula o tilde y se normaliza.
const ALERGENOS = [
  "Gluten", "Crustáceos", "Huevos", "Pescado", "Cacahuetes", "Soja", "Lácteos",
  "Frutos de cáscara", "Apio", "Mostaza", "Sésamo", "Sulfitos", "Altramuces", "Moluscos",
];
const plano = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const ALERGENO_POR_CLAVE = new Map(ALERGENOS.map((a) => [plano(a), a]));
/** Lista de alérgenos válidos, o null si alguno no es de los 14. */
function alergenos(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const x of v.slice(0, 14)) {
    const a = ALERGENO_POR_CLAVE.get(plano(x));
    if (!a) return null;
    if (!out.includes(a)) out.push(a);
  }
  return out;
}

// ---------- Saneado de entrada ----------

/** Texto recortado a `max` caracteres, sin caracteres de control. */
const txt = (v, max) =>
  String(v ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);

/** Número dentro de [min, max], o `defecto` si no es número. */
const num = (v, min, max, defecto) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return defecto;
  return Math.min(max, Math.max(min, n));
};

const esFecha = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const esHora = (v) => typeof v === "string" && /^\d{2}:\d{2}$/.test(v);
const idValido = (v) => v === null || v === undefined || v === "" || /^\d{1,18}$/.test(String(v));

// ---------- Traductores hacia el panel (idénticos a staffApi.js) ----------

function aTabla(f) {
  return {
    id: String(f.id),
    name: f.nombre || "",
    seats: f.capacidad || 0,
    status: MESA_ESTADO_EN[f.estado] || "free",
    x: f.pos_x == null ? 50 : Number(f.pos_x),
    y: f.pos_y == null ? 50 : Number(f.pos_y),
    shape: f.forma || "square",
    model: f.modelo || "",
    rotation: f.rotacion || 0,
    zone: f.zona || "Interior",
    floorId: f.planta_id == null ? null : String(f.planta_id),
  };
}

const aPlanta = (f) => ({ id: String(f.id), name: f.nombre || "", order: f.orden || 0 });

function aDecoracion(f) {
  return {
    id: String(f.id),
    name: f.nombre || "",
    type: f.tipo || "plant",
    x: f.pos_x == null ? 50 : Number(f.pos_x),
    y: f.pos_y == null ? 50 : Number(f.pos_y),
    width: f.ancho == null ? 40 : Number(f.ancho),
    height: f.alto == null ? 40 : Number(f.alto),
    rotation: f.rotacion || 0,
    plantModel: f.modelo_planta || undefined,
    floorId: f.planta_id == null ? null : String(f.planta_id),
  };
}

function aReserva(f) {
  return {
    id: String(f.id),
    customerName: f.nombre || "",
    customerPhone: f.telefono || "",
    date: f.fecha || "",
    time: String(f.hora || "").slice(0, 5),
    pax: f.personas || 0,
    tableId: f.mesa_id ? String(f.mesa_id) : "",
    secondaryTableId: f.mesa_id_secundaria ? String(f.mesa_id_secundaria) : "",
    status: RES_ESTADOS.includes(f.status) ? f.status : "confirmed",
    notes: f.notas || "",
    allergies: f.alergias || [],
    autoConfirmMessage: true,
    createdAt: f.created_at || "",
    seatedAt: f.sentada_at || undefined,
    customDurationMinutes: f.duracion_min || undefined,
    source: f.origen || f.canal || "panel",
    externalId: f.external_id || undefined,
    code: f.id_reserva || undefined,
    shift: f.turno || undefined,
    lopdAccepted: f.lopd_acepta === true,
  };
}

const aCliente = (f) => ({
  id: String(f.id),
  phone: f.telefono || "",
  name: f.nombre || "",
  knownAllergies: f.alergenos_conocidos || [],
  preferences: f.preferencias || "",
  lastVisit: f.ultima_visita || "",
  visits: f.visitas || 0,
});

const aPlato = (f) => ({
  id: String(f.id),
  name: f.nombre || "",
  category: f.categoria || "",
  description: f.descripcion || "",
  price: f.precio == null ? null : Number(f.precio),
  allergens: f.alergenos || [],
  recommended: f.destacado === true,
  available: f.disponible !== false,
  order: f.orden || 0,
});

const aTurno = (f) => ({
  id: String(f.id),
  nombre: f.nombre,
  horaInicio: String(f.hora_inicio || "").slice(0, 5),
  horaFin: String(f.hora_fin || "").slice(0, 5),
  dias: f.dias || [],
  activo: f.activo !== false,
});

const aInfo = (f) => ({
  id: String(f.id),
  key: f.clave || "",
  question: f.pregunta || "",
  answer: f.respuesta || "",
  order: f.orden || 0,
});

const aMensaje = (f) => ({
  id: String(f.id),
  type: f.tipo,
  to: f.destinatario || "",
  body: f.cuerpo || "",
  data: f.datos || null,
  createdAt: f.created_at,
});

// ---------- Utilidades ----------

async function hayHueco(ctx, tabla) {
  const filas = await db.listar(ctx, tabla, { columnas: "id" });
  return filas.length < MAXIMOS[tabla];
}

const errorAlergeno = () =>
  error(400, "alergeno_no_valido", `Los alérgenos tienen que ser de los 14 oficiales: ${ALERGENOS.join(", ")}.`);

const llenoError = (tabla) =>
  error(409, "limite_demo", `La demo admite como máximo ${MAXIMOS[tabla]} elementos aquí. Se reinicia cada noche.`);

/** 404 si la fila no existe (o es de otro restaurante: para esta sesión, no existe). */
const noExiste = (codigo) => error(404, codigo);

const programarPrompt = (env) =>
  env.GUARDIAN.get(env.GUARDIAN.idFromName("global"))
    .programarPrompt()
    .catch((err) => console.error("[panel] no se pudo programar el prompt:", err.message));

function camposMesa(b) {
  const c = {};
  if (b.name !== undefined) c.nombre = txt(b.name, 40);
  if (b.seats !== undefined) c.capacidad = Math.round(num(b.seats, 1, 20, 2));
  if (b.zone !== undefined) c.zona = txt(b.zone, 40) || "Interior";
  if (b.status !== undefined) c.estado = MESA_ESTADO_ES[b.status] || "Libre";
  if (b.x !== undefined) c.pos_x = num(b.x, -5000, 5000, 50);
  if (b.y !== undefined) c.pos_y = num(b.y, -5000, 5000, 50);
  if (b.shape !== undefined) c.forma = FORMAS.includes(b.shape) ? b.shape : "square";
  if (b.model !== undefined) c.modelo = txt(b.model, 40) || null;
  if (b.rotation !== undefined) c.rotacion = Math.round(num(b.rotation, -360, 360, 0));
  if (b.floorId !== undefined) c.planta_id = idValido(b.floorId) && b.floorId ? b.floorId : null;
  return c;
}

function camposDecoracion(b) {
  const c = {};
  if (b.name !== undefined) c.nombre = txt(b.name, 40);
  if (b.type !== undefined) c.tipo = txt(b.type, 30) || "plant";
  if (b.x !== undefined) c.pos_x = num(b.x, -5000, 5000, 50);
  if (b.y !== undefined) c.pos_y = num(b.y, -5000, 5000, 50);
  if (b.width !== undefined) c.ancho = num(b.width, 4, 2000, 40);
  if (b.height !== undefined) c.alto = num(b.height, 4, 2000, 40);
  if (b.rotation !== undefined) c.rotacion = Math.round(num(b.rotation, -360, 360, 0));
  if (b.plantModel !== undefined) c.modelo_planta = txt(b.plantModel, 30) || null;
  if (b.floorId !== undefined) c.planta_id = idValido(b.floorId) && b.floorId ? b.floorId : null;
  return c;
}

function camposPlato(b) {
  const c = {};
  if (b.name !== undefined) c.nombre = txt(b.name, 80);
  if (b.category !== undefined) c.categoria = txt(b.category, 40);
  if (b.description !== undefined) c.descripcion = txt(b.description, 400);
  if (b.price !== undefined) c.precio = b.price === null ? null : num(b.price, 0, 1000, null);
  if (b.allergens !== undefined) c.alergenos = alergenos(b.allergens);
  if (b.recommended !== undefined) c.destacado = b.recommended === true;
  if (b.available !== undefined) c.disponible = b.available !== false;
  if (b.order !== undefined) c.orden = Math.round(num(b.order, 0, 10000, 0));
  return c;
}

/** La clave identifica la entrada (p. ej. «parking»): minúsculas, números y _. */
const claveInfo = (v) => plano(v).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

function camposInfo(b) {
  const c = {};
  if (b.key !== undefined) c.clave = claveInfo(b.key);
  if (b.question !== undefined) c.pregunta = txt(b.question, 160);
  if (b.answer !== undefined) c.respuesta = txt(b.answer, 1200);
  if (b.order !== undefined) c.orden = Math.round(num(b.order, 0, 10000, 0));
  return c;
}

// ---------- Validación de turnos (la misma regla que settingsApi.js) ----------

function aMin(hora) {
  const m = String(hora || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}

function revisarTurnos(turnos) {
  if (!Array.isArray(turnos) || turnos.length > 14) {
    return { error: "formato_invalido", mensaje: "No se recibió una lista de franjas válida." };
  }
  for (const [i, t] of turnos.entries()) {
    const donde = `Franja ${i + 1}`;
    if (!TURNOS_VALIDOS.includes(t.nombre)) return { error: "nombre_invalido", indice: i, mensaje: `${donde}: el turno debe ser comida o cena.` };
    const ini = aMin(t.horaInicio);
    const fin = aMin(t.horaFin);
    if (ini === null || fin === null) return { error: "hora_invalida", indice: i, mensaje: `${donde}: las horas deben ir en formato HH:MM.` };
    if (ini >= fin) return { error: "franja_invertida", indice: i, mensaje: `${donde}: la hora de fin debe ser posterior a la de inicio.` };
    const dias = Array.isArray(t.dias) ? t.dias.map(Number) : [];
    if (!dias.length || dias.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
      return { error: "dias_invalidos", indice: i, mensaje: `${donde}: elige al menos un día de la semana.` };
    }
  }
  const activas = turnos.map((t, i) => ({ ...t, i })).filter((t) => t.activo !== false);
  for (let a = 0; a < activas.length; a++) {
    for (let b = a + 1; b < activas.length; b++) {
      if (!activas[a].dias.some((d) => activas[b].dias.map(Number).includes(Number(d)))) continue;
      if (aMin(activas[a].horaInicio) < aMin(activas[b].horaFin) && aMin(activas[b].horaInicio) < aMin(activas[a].horaFin)) {
        return { error: "franjas_solapadas", indice: activas[b].i, mensaje: `Las franjas ${activas[a].i + 1} y ${activas[b].i + 1} se pisan en algún día. Sepáralas.` };
      }
    }
  }
  return null;
}

// ---------- Rutas ----------

const CAMPOS_DE_SITIO = ["date", "time", "pax", "tableId", "secondaryTableId", "customDurationMinutes"];

export const rutasPanel = [
  // Mesas
  ["GET", "/api/tables", async ({ ctx }) => json((await db.listar(ctx, MESAS, { orden: "nombre.asc" })).map(aTabla))],
  ["POST", "/api/tables", async ({ ctx, request }) => {
    if (!(await hayHueco(ctx, MESAS))) return llenoError(MESAS);
    const b = await leerJson(request);
    const c = { nombre: "Mesa", capacidad: 2, zona: "Interior", estado: "Libre", pos_x: 50, pos_y: 50, forma: "square", rotacion: 0, ...camposMesa(b) };
    return json(aTabla(await db.crear(ctx, MESAS, c)), 201);
  }],
  ["PATCH", "/api/tables/:id", async ({ ctx, request, params }) => {
    const fila = await db.actualizar(ctx, MESAS, params.id, camposMesa(await leerJson(request)));
    return fila ? json(aTabla(fila)) : noExiste("mesa_no_encontrada");
  }],
  ["DELETE", "/api/tables/:id", async ({ ctx, params }) =>
    (await db.borrar(ctx, MESAS, params.id)) ? json({ ok: true }) : noExiste("mesa_no_encontrada")],

  // Plantas
  ["GET", "/api/floors", async ({ ctx }) => json((await db.listar(ctx, PLANTAS, { orden: "orden.asc" })).map(aPlanta))],
  ["POST", "/api/floors", async ({ ctx, request }) => {
    if (!(await hayHueco(ctx, PLANTAS))) return llenoError(PLANTAS);
    const b = await leerJson(request);
    const nombre = txt(b.name, 40);
    if (!nombre) return error(400, "nombre_vacio");
    return json(aPlanta(await db.crear(ctx, PLANTAS, { nombre, orden: Math.round(num(b.order, 0, 100, 0)) })), 201);
  }],
  ["PATCH", "/api/floors/:id", async ({ ctx, request, params }) => {
    const b = await leerJson(request);
    const c = {};
    if (b.name !== undefined) {
      c.nombre = txt(b.name, 40);
      if (!c.nombre) return error(400, "nombre_vacio");
    }
    if (b.order !== undefined) c.orden = Math.round(num(b.order, 0, 100, 0));
    const fila = await db.actualizar(ctx, PLANTAS, params.id, c);
    return fila ? json(aPlanta(fila)) : noExiste("planta_no_encontrada");
  }],
  ["DELETE", "/api/floors/:id", async ({ ctx, params }) => {
    const plantas = await db.listar(ctx, PLANTAS, { orden: "orden.asc" });
    if (!plantas.some((p) => String(p.id) === params.id)) return noExiste("planta_no_encontrada");
    if (plantas.length <= 1) return error(400, "ultima_planta");
    const destino = plantas.find((p) => String(p.id) !== params.id);
    const mudar = async (tabla) => {
      const filas = await db.listar(ctx, tabla, { filtros: { planta_id: params.id } });
      for (const f of filas) await db.actualizar(ctx, tabla, f.id, { planta_id: destino.id });
      return filas.length;
    };
    const mesas = await mudar(MESAS);
    const decoraciones = await mudar(DECORACIONES);
    await db.borrar(ctx, PLANTAS, params.id);
    return json({ ok: true, movidas: { mesas, decoraciones }, destino: aPlanta(destino) });
  }],

  // Decoraciones
  ["GET", "/api/decorations", async ({ ctx }) => json((await db.listar(ctx, DECORACIONES, { orden: "id.asc" })).map(aDecoracion))],
  ["POST", "/api/decorations", async ({ ctx, request }) => {
    if (!(await hayHueco(ctx, DECORACIONES))) return llenoError(DECORACIONES);
    const c = { nombre: "", tipo: "plant", pos_x: 50, pos_y: 50, ancho: 40, alto: 40, rotacion: 0, ...camposDecoracion(await leerJson(request)) };
    return json(aDecoracion(await db.crear(ctx, DECORACIONES, c)), 201);
  }],
  ["PATCH", "/api/decorations/:id", async ({ ctx, request, params }) => {
    const fila = await db.actualizar(ctx, DECORACIONES, params.id, camposDecoracion(await leerJson(request)));
    return fila ? json(aDecoracion(fila)) : noExiste("decoracion_no_encontrada");
  }],
  ["DELETE", "/api/decorations/:id", async ({ ctx, params }) =>
    (await db.borrar(ctx, DECORACIONES, params.id)) ? json({ ok: true }) : noExiste("decoracion_no_encontrada")],

  // Reservas
  ["GET", "/api/reservations", async ({ ctx, url }) => {
    const date = url.searchParams.get("date");
    const filtros = esFecha(date) ? { fecha: date } : { fecha: ["gte", new Date().toISOString().slice(0, 10)] };
    return json((await db.listar(ctx, RESERVAS, { filtros, orden: "fecha.asc", limite: 500 })).map(aReserva));
  }],
  ["POST", "/api/reservations", async ({ ctx, request }) => {
    const b = await leerJson(request);
    if (!esFecha(b.date) || !esHora(b.time)) return error(400, "datos_incompletos", "Faltan la fecha o la hora.");
    if (!idValido(b.tableId) || !idValido(b.secondaryTableId)) return error(400, "mesa_no_encontrada");
    const r = await escribir.crearReserva(ctx, {
      fecha: b.date,
      hora: b.time,
      personas: Math.round(num(b.pax, 1, 30, 0)),
      nombre: txt(b.customerName, 60),
      telefono: txt(b.customerPhone, 20),
      notas: txt(b.notes, 300),
      canal: "panel",
      lopd: b.lopdAccepted === true,
      mesaId: b.tableId || null,
      mesaIdSecundaria: b.secondaryTableId || null,
      duracionMin: b.customDurationMinutes ? Math.round(num(b.customDurationMinutes, 15, 480, 120)) : null,
    });
    if (!r.creada) {
      const explicacion = {
        fuera_de_horario: horario.explicar(r.horario || {}),
        sin_mesa: "No queda ninguna mesa libre a esa hora.",
        mesa_ocupada: r.choca ? `Esa mesa ya la tiene ${r.choca} en ese horario.` : "Esa mesa ya está ocupada en ese horario.",
        mesa_no_encontrada: "Esa mesa ya no existe en el plano.",
        mesa_secundaria_ocupada: r.choca ? `La mesa con la que quieres fusionar ya la tiene ${r.choca} en ese horario.` : "La mesa con la que quieres fusionar ya está ocupada en ese horario.",
        mesa_secundaria_no_encontrada: "La mesa con la que quieres fusionar ya no existe en el plano.",
        capacidad_insuficiente: `La mesa ${r.mesa || ""} tiene ${r.capacidad ?? "?"} plazas y no llega para ${b.pax} personas. Fusiónala con otra mesa o elige una más grande.`,
        duplicada: "Ese cliente ya tiene una reserva ese mismo turno.",
        datos_incompletos: "Faltan datos para crear la reserva.",
      };
      return error(409, r.motivo, explicacion[r.motivo] || "No se pudo crear la reserva.");
    }
    return json(aReserva(await db.obtener(ctx, RESERVAS, r.reserva.id)), 201);
  }],
  ["PATCH", "/api/reservations/:id", async ({ ctx, request, params }) => {
    const b = await leerJson(request);
    const cambios = {};
    if (b.date !== undefined && !esFecha(b.date)) return error(400, "fecha_invalida");
    if (b.time !== undefined && !esHora(b.time)) return error(400, "hora_invalida");
    if (!idValido(b.tableId) || !idValido(b.secondaryTableId)) return error(400, "mesa_no_encontrada");

    // Igual que staffApi.js: solo si se toca algo que cambia el sitio se
    // revalida horario, mesa y capacidad. Cambiar solo el estado (sentar,
    // completar, anular) no puede fallar por eso.
    if (CAMPOS_DE_SITIO.some((c) => b[c] !== undefined)) {
      const actual = await db.obtener(ctx, RESERVAS, params.id);
      if (!actual) return noExiste("reserva_no_encontrada");
      const fecha = b.date ?? actual.fecha;
      const hora = b.time ?? String(actual.hora || "").slice(0, 5);
      const mesaId = b.tableId !== undefined ? b.tableId : actual.mesa_id;
      const mesaIdSecundaria = b.secondaryTableId !== undefined ? b.secondaryTableId || null : actual.mesa_id_secundaria;
      const pax = b.pax !== undefined ? Math.round(num(b.pax, 1, 30, actual.personas)) : actual.personas;
      const duracion = b.customDurationMinutes !== undefined ? b.customDurationMinutes : actual.duracion_min;

      const apertura = await horario.comprobar(ctx, fecha, hora);
      if (!apertura.abierto) return error(409, "fuera_de_horario", horario.explicar(apertura));
      cambios.turno = apertura.turno || (await horario.turnoDe(ctx, fecha, hora));

      if (mesaId) {
        const { libre, choca } = await escribir.mesaLibre(ctx, { fecha, hora, duracion, mesaId, excluirId: params.id });
        if (!libre) return error(409, "mesa_ocupada", choca ? `Esa mesa ya la tiene ${choca} en ese horario.` : "Esa mesa ya está ocupada en ese horario.");
        if (mesaIdSecundaria && String(mesaIdSecundaria) !== String(mesaId)) {
          const seg = await escribir.mesaLibre(ctx, { fecha, hora, duracion, mesaId: mesaIdSecundaria, excluirId: params.id });
          if (!seg.libre) return error(409, "mesa_secundaria_ocupada", seg.choca ? `La mesa con la que quieres fusionar ya la tiene ${seg.choca} en ese horario.` : "La mesa con la que quieres fusionar ya está ocupada en ese horario.");
          cambios.mesa_id_secundaria = mesaIdSecundaria;
        } else {
          const mesa = await db.obtener(ctx, MESAS, mesaId);
          if (mesa && pax - mesa.capacidad > 1) {
            return error(409, "capacidad_insuficiente", `La mesa ${mesa.nombre} tiene ${mesa.capacidad} plazas y no llega para ${pax} personas. Fusiónala con otra mesa o elige una más grande.`);
          }
          cambios.mesa_id_secundaria = null;
        }
      }
    }

    if (b.customerName !== undefined) cambios.nombre = txt(b.customerName, 60);
    if (b.customerPhone !== undefined) cambios.telefono = txt(b.customerPhone, 20);
    if (b.date !== undefined) cambios.fecha = b.date;
    if (b.time !== undefined) cambios.hora = b.time;
    if (b.pax !== undefined) cambios.personas = Math.round(num(b.pax, 1, 30, 1));
    if (b.tableId !== undefined) cambios.mesa_id = b.tableId || null;
    if (b.status !== undefined) cambios.status = RES_ESTADOS.includes(b.status) ? b.status : "confirmed";
    if (b.notes !== undefined) cambios.notas = txt(b.notes, 300);
    if (b.allergies !== undefined) {
    cambios.alergias = alergenos(b.allergies);
    if (cambios.alergias === null) return errorAlergeno();
  }
    if (b.seatedAt !== undefined) cambios.sentada_at = b.seatedAt ? txt(b.seatedAt, 40) : null;
    if (b.customDurationMinutes !== undefined) cambios.duracion_min = b.customDurationMinutes ? Math.round(num(b.customDurationMinutes, 15, 480, 120)) : null;
    if (b.lopdAccepted !== undefined) cambios.lopd_acepta = Boolean(b.lopdAccepted);

    const fila = await db.actualizar(ctx, RESERVAS, params.id, cambios);
    return fila ? json(aReserva(fila)) : noExiste("reserva_no_encontrada");
  }],

  // Clientes (ficticios: los crea la semilla y las reservas de la demo)
  ["GET", "/api/customers", async ({ ctx }) => json((await db.listar(ctx, CLIENTES, { orden: "nombre.asc", limite: 500 })).map(aCliente))],

  // Carta
  ["GET", "/api/menu", async ({ ctx }) => json((await db.listar(ctx, CARTA, { orden: "orden.asc" })).map(aPlato))],
  ["POST", "/api/menu", async ({ ctx, request, env }) => {
    if (!(await hayHueco(ctx, CARTA))) return llenoError(CARTA);
    const c = { nombre: "Plato", categoria: "", descripcion: "", precio: null, alergenos: [], destacado: false, disponible: true, orden: 0, ...camposPlato(await leerJson(request)) };
    if (!c.nombre) return error(400, "nombre_vacio");
    if (c.alergenos === null) return errorAlergeno();
    const fila = await db.crear(ctx, CARTA, c);
    await programarPrompt(env);
    return json(aPlato(fila), 201);
  }],
  ["PATCH", "/api/menu/:id", async ({ ctx, request, params, env }) => {
    const c = camposPlato(await leerJson(request));
    if (c.alergenos === null) return errorAlergeno();
    const fila = await db.actualizar(ctx, CARTA, params.id, c);
    if (!fila) return noExiste("plato_no_encontrado");
    await programarPrompt(env);
    return json(aPlato(fila));
  }],
  ["DELETE", "/api/menu/:id", async ({ ctx, params, env }) => {
    if (!(await db.borrar(ctx, CARTA, params.id))) return noExiste("plato_no_encontrado");
    await programarPrompt(env);
    return json({ ok: true });
  }],

  // Horario de servicio
  ["GET", "/api/settings/turnos", async ({ ctx, local }) =>
    json({
      duracionReservaMin: local?.duracionReservaMin || 120,
      turnos: (await db.listar(ctx, TURNOS, { orden: "hora_inicio.asc" })).map(aTurno),
    })],
  ["PUT", "/api/settings/turnos", async ({ ctx, request, env, local }) => {
    const { turnos } = await leerJson(request);
    const problema = revisarTurnos(turnos);
    if (problema) return json(problema, 400);
    // La duración estándar se queda fija en la demo: cambiarla altera todas
    // las reservas del día de golpe y el siguiente visitante no lo entendería.
    const actuales = await db.listar(ctx, TURNOS, {});
    for (const f of actuales) await db.borrar(ctx, TURNOS, f.id);
    for (const t of turnos) {
      await db.crear(ctx, TURNOS, {
        nombre: t.nombre,
        hora_inicio: t.horaInicio,
        hora_fin: t.horaFin,
        dias: t.dias.map(Number),
        activo: t.activo !== false,
      });
    }
    horario.invalidar(ctx.restaurante);
    await programarPrompt(env);
    return json({
      duracionReservaMin: local?.duracionReservaMin || 120,
      turnos: (await db.listar(ctx, TURNOS, { orden: "hora_inicio.asc" })).map(aTurno),
    });
  }],

  // Información del local (dirección, políticas, preguntas frecuentes): lo
  // que Cira sabe sin consultar herramientas.
  ["GET", "/api/info-local", async ({ ctx }) => json((await db.listar(ctx, INFO, { orden: "orden.asc" })).map(aInfo))],
  ["POST", "/api/info-local", async ({ ctx, request, env }) => {
    if (!(await hayHueco(ctx, INFO))) return llenoError(INFO);
    const c = { orden: 0, ...camposInfo(await leerJson(request)) };
    if (!c.clave && c.pregunta) c.clave = claveInfo(c.pregunta);
    if (!c.clave || !c.pregunta || !c.respuesta) return error(400, "datos_incompletos", "Faltan la pregunta o la respuesta.");
    const fila = await db.crear(ctx, INFO, c);
    await programarPrompt(env);
    return json(aInfo(fila), 201);
  }],
  ["PATCH", "/api/info-local/:id", async ({ ctx, request, params, env }) => {
    const fila = await db.actualizar(ctx, INFO, params.id, camposInfo(await leerJson(request)));
    if (!fila) return noExiste("info_no_encontrada");
    await programarPrompt(env);
    return json(aInfo(fila));
  }],
  ["DELETE", "/api/info-local/:id", async ({ ctx, params, env }) => {
    if (!(await db.borrar(ctx, INFO, params.id))) return noExiste("info_no_encontrada");
    await programarPrompt(env);
    return json({ ok: true });
  }],

  // Bandeja de «mensajes que se habrían enviado» (confirmaciones, avisos...)
  ["GET", "/api/mensajes", async ({ ctx }) =>
    json((await db.listar(ctx, BANDEJA, { orden: "created_at.desc", limite: 50 })).map(aMensaje))],

  // Configuración: en la demo solo se muestra el nombre. Las credenciales de
  // Vapi, WhatsApp e integraciones no existen aquí.
  ["GET", "/api/settings", async ({ local }) =>
    json({
      slug: local.slug,
      nombre: local.nombre,
      demo: true,
      googleReviewUrl: "",
      staffWhatsApp: "",
      voz: { configured: true, assistantId: "", telefono: "", apiKeyPropia: false, apiKeyMasked: "" },
      whatsapp: { configured: false, accountSid: "", from: "", authTokenMasked: "", webhookUrl: "" },
      integracion: { proveedores: [], proveedor: "", activa: false, restauranteExternoId: "", apiKeyMasked: "", authMode: "", accessToken: "", webhookUrl: "", ultimaSync: "" },
    })],
];

/** Rutas del panel que existen en Express pero no en la demo. */
export const PREFIJOS_NO_DISPONIBLES = ["/api/settings/", "/api/call/", "/api/auth/change-password"];
