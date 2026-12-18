/**
 * Backend de demo de Cira en Cloudflare Workers (fase 5 de docs/PLAN.md).
 *
 *   /api/*      API del panel y de la página de la demo. CORS con lista cerrada,
 *               sesión de demo en Authorization, Turnstile y cuotas.
 *   /vapi/*     webhooks de Vapi (herramientas y eventos de llamada), de
 *               servidor a servidor, con secreto compartido.
 *   /health     qué está configurado (nunca valores); ?comprobar=1 lee Supabase.
 *   cron        reinicio nocturno de los datos de la demo.
 *
 * Datos: Supabase Free (proyecto solo de demo) por PostgREST, con los mismos
 * módulos de src/services que usaba el servidor Express.
 */

import { Guardian } from "./guardian.js";
import { json, error, ipDe } from "./http.js";
import { preflight, origenValido, conCors } from "./cors.js";
import { leerSesion, localDemo } from "./sesion.js";
import { rutasPanel, PREFIJOS_NO_DISPONIBLES } from "./rutas/panel.js";
import { rutasPublicas } from "./rutas/publicas.js";
import { rutasSimulador } from "./rutas/simulador.js";
import { rutasVapi } from "./rutas/vapi.js";
import { actualizarPromptCira } from "./conocimiento.js";
import horario from "../../src/services/horario.js";
import registry from "../../src/services/repo/restaurantes.js";

export { Guardian };

// ---------- Enrutado ----------

function compilar(rutas) {
  return rutas.map(([metodo, patron, fn]) => {
    const nombres = [];
    const re = new RegExp(
      "^" + patron.replace(/:([a-zA-Z]+)/g, (_, n) => (nombres.push(n), "([^/]+)")) + "$"
    );
    return { metodo, re, nombres, fn };
  });
}

function buscar(tabla, metodo, ruta) {
  let existeRuta = false;
  for (const r of tabla) {
    const m = ruta.match(r.re);
    if (!m) continue;
    existeRuta = true;
    if (r.metodo !== metodo) continue;
    const params = {};
    r.nombres.forEach((n, i) => (params[n] = decodeURIComponent(m[i + 1])));
    return { fn: r.fn, params };
  }
  return existeRuta ? { metodoNoPermitido: true } : null;
}

const PUBLICAS = compilar(rutasPublicas);
const PRIVADAS = compilar([
  ["GET", "/api/auth/me", async ({ local }) =>
    json({ user: { email: "visitante@demo", nombre: "Visitante", rol: "demo" }, restaurant: { slug: local.slug, nombre: local.nombre } })],
  ...rutasSimulador,
  ...rutasPanel,
]);
const VAPI = compilar(rutasVapi);

// ---------- Utilidades ----------

const guardianDe = (env) => env.GUARDIAN.get(env.GUARDIAN.idFromName("global"));

/**
 * Con ?comprobar=1 hace además una lectura real del restaurante de demo en
 * Supabase (una fila, por clave primaria), para saber que la URL y la clave
 * secreta funcionan sin tener que entrar en la demo. Nunca devuelve valores.
 */
async function comprobarSupabase(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return "sin_configurar";
  try {
    // Sin caché: la idea es comprobar la conexión de ahora.
    registry.invalidar();
    const local = await Promise.race([
      registry.porSlug(env.DEMO_RESTAURANTE),
      new Promise((_, no) => setTimeout(() => no(new Error("tiempo agotado")), 5000)),
    ]);
    return local ? "ok" : "sin_restaurante_demo";
  } catch (err) {
    console.error("[health] Supabase no responde:", err && err.message);
    return "error";
  }
}

async function salud(env, url) {
  const hay = (k) => Boolean(env[k]);
  const extra = url.searchParams.get("comprobar") === "1" ? { supabaseResponde: await comprobarSupabase(env) } : {};
  return json({
    ok: true,
    demo: env.DEMO_RESTAURANTE,
    configurado: {
      supabase: hay("SUPABASE_URL") && hay("SUPABASE_SERVICE_KEY"),
      sesiones: hay("DEMO_JWT_SECRET"),
      turnstile: hay("TURNSTILE_SECRET_KEY"),
      vapi: hay("VAPI_PRIVATE_KEY") && hay("VAPI_ORG_ID") && hay("VAPI_ASSISTANT_ID"),
      vapiWebhook: hay("VAPI_WEBHOOK_SECRET"),
      simulador: hay("ANTHROPIC_API_KEY"),
    },
    origenes: String(env.ALLOWED_ORIGINS || "").split(",").filter(Boolean).length,
    ...extra,
  });
}

/** Errores lanzados con `estado` (cuerpo grande, JSON roto) se respetan; el resto es 500. */
function aRespuestaError(err, donde) {
  if (err && err.estado) return error(err.estado, err.message);
  // Restricciones de la base (CHECK, UNIQUE, tipos): es un dato mal formado
  // que se coló, no una avería. Se dice como tal y sin detalles internos.
  const m = String(err && err.message);
  if (/"code":"23505"/.test(m)) return error(409, "duplicado", "Ya existe un elemento con esos datos.");
  if (/"code":"(23514|23502|22\w{3}|23503)"/.test(m)) return error(400, "dato_no_valido", "Algún dato no tiene el formato esperado.");
  console.error(`[worker] ${donde}:`, err && err.stack ? err.stack : err);
  // El detalle va al registro, no al navegador: podría llevar nombres internos.
  return error(500, "error_interno", "Algo ha fallado en el servidor de la demo.");
}

// ---------- /api ----------

async function atenderApi(request, env, url) {
  if (request.method === "OPTIONS") return preflight(request, env);

  // Sin origen de la lista no hay API: ni para navegadores de otras webs ni
  // para scripts que no digan de dónde vienen.
  const origen = origenValido(request, env);
  if (!origen) return error(403, "origen_no_permitido");

  const ip = ipDe(request);
  if (env.LIMITE_IP) {
    const { success } = await env.LIMITE_IP.limit({ key: ip });
    if (!success) return conCors(error(429, "demasiadas_peticiones", "Vas muy rápido. Espera unos segundos."), origen);
  }

  const ruta = url.pathname.replace(/\/+$/, "") || "/";
  const base = { request, env, url, ip, origen };

  try {
    const pub = buscar(PUBLICAS, request.method, ruta);
    if (pub?.fn) return conCors(await pub.fn({ ...base, params: pub.params }), origen);

    const priv = buscar(PRIVADAS, request.method, ruta);
    if (!pub && !priv && PREFIJOS_NO_DISPONIBLES.some((p) => ruta.startsWith(p))) {
      return conCors(error(403, "no_disponible_en_demo", "Esta opción no está disponible en la demo."), origen);
    }
    if (!priv) return conCors(error(404, "no_encontrado"), origen);
    if (priv.metodoNoPermitido) return conCors(error(405, "metodo_no_permitido"), origen);

    const sesion = await leerSesion(request, env);
    if (!sesion) return conCors(error(401, "sesion_expirada"), origen);

    // Las lecturas solo pasan el límite por IP; las escrituras, además, una
    // cuota por sesión (el reinicio nocturno limpia, pero hasta entonces el
    // siguiente visitante tiene que encontrar algo usable).
    if (request.method !== "GET") {
      const c = await guardianDe(env).consumir(`panel:${sesion.sid}`, Number(env.PANEL_ESCRITURAS_10MIN) || 120, 600);
      if (!c.ok) return conCors(error(429, "demasiados_cambios", "Has hecho muchos cambios seguidos. Espera unos minutos.", { reintentarEn: c.reintentarEn }), origen);
    }

    const local = await localDemo(env);
    const res = await priv.fn({ ...base, params: priv.params, sesion, local, ctx: local.ctx });
    return conCors(res, origen);
  } catch (err) {
    return conCors(aRespuestaError(err, `${request.method} ${ruta}`), origen);
  }
}

// ---------- Reinicio nocturno ----------

async function rpc(env, funcion, cuerpo = {}) {
  const key = env.SUPABASE_SERVICE_KEY;
  const cab = { apikey: key, "Content-Type": "application/json" };
  if (!key.startsWith("sb_")) cab.Authorization = `Bearer ${key}`;
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/${funcion}`, {
    method: "POST",
    headers: cab,
    body: JSON.stringify(cuerpo),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`Supabase ${res.status} en rpc/${funcion}: ${texto.slice(0, 200)}`);
  return texto ? JSON.parse(texto) : null;
}

/**
 * Vuelve a sembrar el restaurante ficticio (supabase/seed-demo.sql define la
 * función), limpia contadores viejos y reescribe el prompt de Cira con los
 * datos recién sembrados. Cada paso aísla sus errores: que Vapi falle no debe
 * dejar la demo sin reiniciar.
 */
export async function reiniciarDemo(env) {
  const informe = {};
  try {
    informe.datos = await rpc(env, "demo_reiniciar");
    horario.invalidar();
    registry.invalidar();
  } catch (err) {
    informe.error_datos = err.message;
    console.error("[cron] reinicio de datos fallido:", err.message);
  }
  try {
    informe.guardian = await guardianDe(env).limpiar();
  } catch (err) {
    informe.error_guardian = err.message;
  }
  try {
    informe.prompt = await actualizarPromptCira(env);
  } catch (err) {
    informe.error_prompt = err.message;
    console.error("[cron] prompt de Cira no actualizado:", err.message);
  }
  console.log("[cron] reinicio de la demo:", JSON.stringify(informe));
  return informe;
}

// ---------- Entrada ----------

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/health") return salud(env, url);

    if (url.pathname.startsWith("/api/")) return atenderApi(request, env, url);

    if (url.pathname.startsWith("/vapi/")) {
      const r = buscar(VAPI, request.method, url.pathname);
      if (!r) return error(404, "no_encontrado");
      if (r.metodoNoPermitido) return error(405, "metodo_no_permitido");
      try {
        return await r.fn({ request, env, url, params: r.params });
      } catch (err) {
        return aRespuestaError(err, `vapi ${url.pathname}`);
      }
    }

    return error(404, "no_encontrado");
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(reiniciarDemo(env));
  },
};
