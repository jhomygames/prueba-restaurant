/**
 * Avisos al cliente y al encargado, SIMULADOS.
 *
 * En la demo no sale ningún WhatsApp ni SMS de verdad: cada aviso que el
 * sistema habría enviado se escribe en la tabla `mensajes_simulados`, y el
 * panel lo enseña en una bandeja. Sustituye a `notificaciones.js` (que
 * disparaba los flujos de n8n) y a `transferToHuman.js` (que mandaba un
 * WhatsApp al encargado con Twilio).
 *
 * Solo depende de `supabaseClient`, que usa `fetch`: así este módulo funciona
 * igual en Node que en un Cloudflare Worker.
 *
 * Un aviso que no se guarda NUNCA debe tumbar la reserva: la reserva ya está
 * hecha y es lo que importa. Todos los fallos se registran y se tragan, y cada
 * función devuelve { guardado, motivo? } en vez de lanzar.
 */

const db = require("./supabaseClient");

const TABLA = "mensajes_simulados";

async function guardar(ctx, { tipo, destinatario = "", cuerpo, datos = null }) {
  try {
    await db.crear(ctx, TABLA, { tipo, destinatario: destinatario || "", cuerpo, datos });
    return { guardado: true };
  } catch (err) {
    console.error(`[avisos] no se pudo guardar el aviso "${tipo}":`, err.message);
    return { guardado: false, motivo: "error_guardando" };
  }
}

/** Nombre de pila, para que el mensaje suene a persona y no a plantilla. */
function pila(nombre) {
  return String(nombre || "").trim().split(/\s+/)[0] || "";
}

function saludo(nombre) {
  const n = pila(nombre);
  return n ? `Hola ${n}` : "Hola";
}

function nombreLocal(local) {
  return (local && local.nombre) || "el restaurante";
}

/**
 * Sin teléfono no hay a quién avisar, y sin consentimiento no se debe. Es la
 * misma regla que aplicaba el envío real: la demo no la relaja.
 */
function puedeAvisar(reserva, lopd) {
  if (!reserva || !reserva.customer_phone) return { ok: false, motivo: "sin_telefono" };
  if (lopd === false) return { ok: false, motivo: "sin_consentimiento" };
  return { ok: true };
}

/** Confirmación tras crear la reserva. `reserva` tiene la forma de repo/reservas. */
async function reservaCreada(local, reserva, { lopd = true } = {}) {
  const p = puedeAvisar(reserva, lopd);
  if (!p.ok) return { guardado: false, motivo: p.motivo };
  return guardar(local.ctx, {
    tipo: "confirmacion",
    destinatario: reserva.customer_phone,
    cuerpo:
      `${saludo(reserva.customer_name)}, tu reserva en ${nombreLocal(local)} está confirmada: ` +
      `${reserva.party_size} personas el ${reserva.date} a las ${reserva.time}. Código ${reserva.code}.`,
    datos: { reserva: reserva.code, fecha: reserva.date, hora: reserva.time, personas: reserva.party_size },
  });
}

/** El aviso de cambio lleva el antes y el después: es lo que da contexto. */
async function reservaModificada(local, antes, despues) {
  const p = puedeAvisar(despues, despues && despues.lopd);
  if (!p.ok) return { guardado: false, motivo: p.motivo };
  return guardar(local.ctx, {
    tipo: "modificacion",
    destinatario: despues.customer_phone,
    cuerpo:
      `${saludo(despues.customer_name)}, hemos cambiado tu reserva en ${nombreLocal(local)}: ` +
      `ahora es el ${despues.date} a las ${despues.time} para ${despues.party_size} personas ` +
      `(antes, el ${antes.date} a las ${antes.time}). El código sigue siendo ${despues.code}.`,
    datos: {
      reserva: despues.code,
      antes: { fecha: antes.date, hora: antes.time, personas: antes.party_size },
      despues: { fecha: despues.date, hora: despues.time, personas: despues.party_size },
    },
  });
}

async function reservaCancelada(local, reserva) {
  const p = puedeAvisar(reserva, reserva && reserva.lopd);
  if (!p.ok) return { guardado: false, motivo: p.motivo };
  return guardar(local.ctx, {
    tipo: "cancelacion",
    destinatario: reserva.customer_phone,
    cuerpo:
      `${saludo(reserva.customer_name)}, hemos anulado tu reserva en ${nombreLocal(local)} ` +
      `del ${reserva.date} a las ${reserva.time}. Esperamos verte pronto.`,
    datos: { reserva: reserva.code, fecha: reserva.date, hora: reserva.time },
  });
}

/**
 * Paso a una persona (grupos grandes, quejas, lo que el agente no cubre). En
 * la demo no hay encargado al otro lado: queda un aviso en la bandeja y el
 * agente se lo dice así al cliente.
 */
async function avisarEncargado(local, { reason, customer_phone, channel }) {
  const r = await guardar(local.ctx, {
    tipo: "aviso_encargado",
    destinatario: local.staffWhatsApp || "encargado",
    cuerpo:
      `Paso a una persona solicitado en ${nombreLocal(local)}. ` +
      `Canal: ${channel || "desconocido"}. Motivo: ${reason || "sin indicar"}. ` +
      `Cliente: ${customer_phone || "no identificado"}.`,
    datos: { motivo: reason || "", canal: channel || "", cliente: customer_phone || "" },
  });
  return { notified: r.guardado, simulado: true };
}

module.exports = { reservaCreada, reservaModificada, reservaCancelada, avisarEncargado };
