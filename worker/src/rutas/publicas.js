/**
 * Rutas que se usan antes de tener sesión: entrar como demo, estado de la voz
 * e inicio de llamada. Todas exigen un origen de la lista (CORS) y las que
 * gastan algo, además, Turnstile y cuota.
 */

import { json, error, leerJson, entero } from "../http.js";
import { verificarTurnstile } from "../turnstile.js";
import { crearSesion, localDemo } from "../sesion.js";
import { firmar } from "../jwt.js";

const guardianDe = (env) => env.GUARDIAN.get(env.GUARDIAN.idFromName("global"));

function opcionesVoz(env) {
  return {
    segundosMax: entero(env.VOZ_SEGUNDOS_MAX, 300),
    minutosTotal: entero(env.VOZ_MINUTOS_TOTAL, 50),
    minutosDia: entero(env.VOZ_MINUTOS_DIA, 10),
    simultaneas: entero(env.VOZ_LLAMADAS_SIMULTANEAS, 2),
    porIpDia: entero(env.VOZ_LLAMADAS_IP_DIA, 3),
  };
}

const MENSAJES_TURNSTILE = "No hemos podido comprobar que eres una persona. Recarga la página e inténtalo de nuevo.";

async function entrarDemo({ request, env, ip }) {
  const b = await leerJson(request);
  const limite = await guardianDe(env).consumir(`sesion:ip:${ip}`, entero(env.SESIONES_IP_HORA, 10), 3600);
  if (!limite.ok) return error(429, "demasiadas_sesiones", "Has abierto muchas sesiones seguidas. Espera un poco.", { reintentarEn: limite.reintentarEn });

  const t = await verificarTurnstile(env, b.turnstileToken, ip, { accion: "sesion" });
  if (!t.ok) return error(403, t.motivo, MENSAJES_TURNSTILE);

  const local = await localDemo(env);
  const s = await crearSesion(env, ip);
  // Misma forma que devolvía /api/auth/login, para que el panel no cambie.
  return json({
    token: s.token,
    caduca: s.caduca,
    user: { email: "visitante@demo", nombre: "Visitante", rol: "demo" },
    restaurant: { slug: local.slug, nombre: local.nombre },
  });
}

async function estadoVoz({ env }) {
  if (!env.VAPI_ASSISTANT_ID || !env.VAPI_PRIVATE_KEY || !env.VAPI_ORG_ID) {
    return json({ disponible: false, motivo: "voz_no_configurada" });
  }
  const e = await guardianDe(env).estadoVoz(opcionesVoz(env));
  return json({ ...e, motivo: e.disponible ? null : e.ocupado ? "ocupado" : "sin_presupuesto" });
}

/**
 * Inicio de llamada web. Devuelve:
 *   - un JWT público de Vapi que caduca en 2 minutos y solo vale desde el
 *     origen que lo pidió y para el asistente Cira, sin overrides salvo
 *     variableValues (allowTransientAssistant: false);
 *   - un ticket de un solo uso que el navegador pasa como variableValues.ticket.
 */
async function iniciarVoz({ request, env, ip, origen }) {
  if (!env.VAPI_ASSISTANT_ID || !env.VAPI_PRIVATE_KEY || !env.VAPI_ORG_ID) {
    return error(503, "voz_no_configurada", "La llamada de voz no está disponible ahora mismo.");
  }
  const b = await leerJson(request);
  const t = await verificarTurnstile(env, b.turnstileToken, ip, { accion: "voz" });
  if (!t.ok) return error(403, t.motivo, MENSAJES_TURNSTILE);

  const TTL = 120;
  const r = await guardianDe(env).emitirTicket({ ip, ttlSeg: TTL, ...opcionesVoz(env) });
  if (!r.ok) {
    const textos = {
      cuota_ip: "Ya has hecho las llamadas de prueba de hoy. Vuelve mañana o mira el vídeo.",
      ocupado: "Cira está atendiendo otra llamada. Prueba en un par de minutos.",
      sin_presupuesto: "Hoy ya no quedan minutos de voz para la demo. Puedes ver el vídeo o usar el simulador de texto.",
    };
    return error(429, r.motivo, textos[r.motivo]);
  }

  const ahora = Math.floor(Date.now() / 1000);
  const token = await firmar(
    {
      orgId: env.VAPI_ORG_ID,
      token: {
        tag: "public",
        restrictions: {
          enabled: true,
          allowedOrigins: [origen],
          allowedAssistantIds: [env.VAPI_ASSISTANT_ID],
          allowTransientAssistant: false,
        },
      },
      iat: ahora,
      exp: ahora + TTL,
    },
    env.VAPI_PRIVATE_KEY
  );

  return json({ token, assistantId: env.VAPI_ASSISTANT_ID, ticket: r.ticket, caduca: r.caduca, segundosMax: opcionesVoz(env).segundosMax });
}

export const rutasPublicas = [
  ["POST", "/api/demo/sesion", entrarDemo],
  ["GET", "/api/voz/estado", estadoVoz],
  ["POST", "/api/voz/iniciar", iniciarVoz],
  // El login con contraseña no existe en la demo.
  ["POST", "/api/auth/login", async () => error(410, "login_no_disponible", "En la demo se entra con el botón «Entrar como demo».")],
];
