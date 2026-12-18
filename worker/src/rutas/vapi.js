/**
 * Webhooks de Vapi: herramientas de Cira y eventos de la llamada.
 *
 * Van de servidor a servidor (no pasan por CORS) y exigen el secreto
 * compartido en `x-vapi-secret` (credencial «server secret» del asistente).
 *
 * El ticket de un solo uso se cierra aquí: cuando Vapi avisa de que la llamada
 * está en curso, el Worker busca el ticket que el navegador pasó en
 * variableValues. Si falta, está caducado o ya lo usó otra llamada, cuelga por
 * la controlUrl. Las herramientas solo atienden llamadas que entraron con
 * ticket válido.
 */

import { json, error, leerJson, igualSeguro, entero } from "../http.js";
import { ejecutarHerramienta } from "../herramientas.js";

const guardianDe = (env) => env.GUARDIAN.get(env.GUARDIAN.idFromName("global"));

function secretoValido(request, env) {
  if (!env.VAPI_WEBHOOK_SECRET) return false; // sin secreto configurado no se atiende a nadie
  const dado = request.headers.get("x-vapi-secret") || "";
  if (igualSeguro(dado, env.VAPI_WEBHOOK_SECRET)) return true;
  return Boolean(env.VAPI_WEBHOOK_SECRET_PREVIO) && igualSeguro(dado, env.VAPI_WEBHOOK_SECRET_PREVIO);
}

async function colgar(controlUrl, motivo) {
  if (!controlUrl || !/^https:\/\/[a-z0-9.-]*vapi\.ai\//i.test(controlUrl)) {
    console.warn(`[vapi] no se puede colgar (${motivo}): controlUrl ausente o no es de Vapi`);
    return false;
  }
  try {
    const res = await fetch(controlUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "end-call" }),
    });
    console.warn(`[vapi] llamada colgada (${motivo}): ${res.status}`);
    return res.ok;
  } catch (err) {
    console.error(`[vapi] fallo al colgar (${motivo}):`, err.message);
    return false;
  }
}

/** El ticket llega en variableValues; si el aviso no lo trae, se pregunta a Vapi. */
async function ticketDe(call, env) {
  const directo = call?.assistantOverrides?.variableValues?.ticket;
  if (directo) return String(directo);
  if (!call?.id || !env.VAPI_PRIVATE_KEY) return null;
  try {
    const res = await fetch(`https://api.vapi.ai/call/${encodeURIComponent(call.id)}`, {
      headers: { Authorization: `Bearer ${env.VAPI_PRIVATE_KEY}` },
    });
    if (!res.ok) return null;
    const completa = await res.json();
    return completa?.assistantOverrides?.variableValues?.ticket || null;
  } catch {
    return null;
  }
}

function segundosDe(mensaje) {
  if (Number.isFinite(mensaje.durationSeconds)) return mensaje.durationSeconds;
  const c = mensaje.call || {};
  const ini = Date.parse(mensaje.startedAt || c.startedAt || "");
  const fin = Date.parse(mensaje.endedAt || c.endedAt || "");
  if (Number.isFinite(ini) && Number.isFinite(fin) && fin > ini) return (fin - ini) / 1000;
  // Sin datos, se cuenta lo máximo: mejor pasarse con el presupuesto que quedarse corto.
  return null;
}

async function eventos({ request, env }) {
  if (!secretoValido(request, env)) return error(401, "secreto_invalido");
  const { message: m = {} } = await leerJson(request);
  const call = m.call || {};
  const guardian = guardianDe(env);
  const segundosMax = entero(env.VOZ_SEGUNDOS_MAX, 300);

  if (m.type === "status-update" && m.status === "in-progress") {
    const controlUrl = call.monitor?.controlUrl;
    // Solo el asistente Cira: el secreto podría reutilizarse por error en otro.
    const asistente = call.assistantId || m.assistant?.id;
    if (env.VAPI_ASSISTANT_ID && asistente && asistente !== env.VAPI_ASSISTANT_ID) {
      await colgar(controlUrl, "asistente_ajeno");
      return json({ ok: false, motivo: "asistente_ajeno" });
    }
    const ticket = await ticketDe(call, env);
    const r = await guardian.consumirTicket({ ticket, callId: call.id, controlUrl });
    if (!r.ok) {
      await colgar(controlUrl, r.motivo);
      return json({ ok: false, motivo: r.motivo });
    }
    return json({ ok: true });
  }

  if (m.type === "end-of-call-report") {
    const s = segundosDe(m);
    await guardian.cerrarLlamada({ callId: call.id, segundos: s == null ? segundosMax : s });
    return json({ ok: true });
  }

  // El resto de mensajes de servidor no se usan en la demo.
  return json({ ok: true });
}

async function tools({ request, env }) {
  if (!secretoValido(request, env)) return error(401, "secreto_invalido");
  const { message: m = {} } = await leerJson(request);
  const lista = m.toolCallList || m.toolCalls || [];
  if (!Array.isArray(lista) || lista.length === 0) return error(400, "sin_herramientas");

  const callId = m.call?.id;
  const activa = await guardianDe(env).llamadaActiva(callId, entero(env.VOZ_SEGUNDOS_MAX, 300));
  const responder = (resultados) => json({ results: resultados });

  if (!activa) {
    return responder(
      lista.slice(0, 5).map((c) => ({
        toolCallId: c.id,
        result: JSON.stringify({ ok: false, codigo: "LLAMADA_NO_AUTORIZADA", mensaje: "Ahora mismo no puedo hacer gestiones." }),
      }))
    );
  }

  // En serie: el Guardian cuenta los topes uno a uno, en orden.
  const resultados = [];
  let hayQueColgar = false;
  for (const c of lista.slice(0, 5)) {
    const nombre = c.name || c.function?.name;
    let args = c.arguments ?? c.function?.arguments ?? {};
    if (typeof args === "string") {
      try {
        args = JSON.parse(args);
      } catch {
        args = null;
      }
    }
    let resultado;
    try {
      resultado = args && typeof args === "object" && !Array.isArray(args)
        ? await ejecutarHerramienta(env, { nombre, args, idConversacion: `voz:${callId}`, canal: "voz" })
        : { ok: false, codigo: "ARGUMENTOS_INVALIDOS", mensaje: "No he entendido bien los datos. ¿Me los repites?" };
    } catch (err) {
      console.error(`[vapi] error en ${nombre}:`, err.message);
      resultado = { ok: false, codigo: "ERROR_SISTEMA", mensaje: "Ha fallado el sistema de reservas. Te paso con el equipo." };
    }
    if (resultado && resultado.colgar) hayQueColgar = true;
    resultados.push({ toolCallId: c.id, result: JSON.stringify(resultado) });
  }
  // Tope total de gestiones alcanzado: Cira lee el mensaje de despedida y se
  // cuelga después (el «say» con endCallAfterSpoken lo dejaría más fino, pero
  // el tope solo salta ante abuso).
  if (hayQueColgar) {
    const url = await guardianDe(env).controlUrl(callId);
    await colgar(url, "tope_llamada");
  }
  return responder(resultados);
}

export const rutasVapi = [
  ["POST", "/vapi/eventos", eventos],
  ["POST", "/vapi/tools", tools],
];
