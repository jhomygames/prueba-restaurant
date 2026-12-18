/**
 * Conocimiento del restaurante para Cira, leído de Supabase.
 *
 * Cira contesta sobre la carta, los horarios y la información del local sin
 * llamar a herramientas: ese conocimiento va dentro de su prompt. El prompt lo
 * construye agente-cira/ (fase 6) a partir de estas filas; aquí solo se leen y
 * se envían a Vapi.
 *
 * Por qué del lado del servidor y no con variableValues desde la web: esas
 * variables las controla el navegador, así que serían una puerta abierta a la
 * inyección de instrucciones. El navegador solo manda su ticket.
 */

import db from "../../src/services/supabaseClient.js";
import registry from "../../src/services/repo/restaurantes.js";
import { promptTexto, cuerpoActualizacion } from "../../agente-cira/index.js";

/** Filas que necesita agente-cira para construir el prompt. */
export async function cargarFilas(env) {
  const ctx = { restaurante: env.DEMO_RESTAURANTE };
  // El directorio va cacheado un minuto; tras el reinicio nocturno se fuerza.
  registry.invalidar();
  const [restaurante, carta, turnos, info] = await Promise.all([
    db.listar({ restaurante: null }, "restaurantes", { filtros: { slug: env.DEMO_RESTAURANTE }, limite: 1 }).then((f) => f[0] || null),
    db.listar(ctx, "carta", { filtros: { disponible: true }, orden: "orden.asc" }),
    db.listar(ctx, "turnos", { filtros: { activo: true }, orden: "hora_inicio.asc" }),
    db.listar(ctx, "info_local", { orden: "orden.asc" }),
  ]);
  if (!restaurante) throw new Error(`No existe el restaurante de demo «${env.DEMO_RESTAURANTE}».`);
  return { restaurante, carta, turnos, infoLocal: info };
}

/** Prompt de sistema de Cira para el simulador de texto. */
export async function promptParaTexto(env) {
  return promptTexto(await cargarFilas(env));
}

/**
 * Reescribe el prompt del asistente Cira en Vapi con los datos actuales.
 * Lo llaman el reinicio nocturno y, con 30 s de retraso, las ediciones del
 * panel (carta, turnos, información del local).
 */
export async function actualizarPromptCira(env) {
  if (!env.VAPI_PRIVATE_KEY || !env.VAPI_ASSISTANT_ID || !env.WORKER_URL || !env.VAPI_WEBHOOK_SECRET) {
    console.warn("[conocimiento] Vapi sin configurar: no se actualiza el prompt de Cira.");
    return { actualizado: false, motivo: "vapi_no_configurado" };
  }
  // Vapi sustituye `model` entero en el PATCH: agente-cira devuelve el bloque
  // completo (prompt con el conocimiento, herramientas apuntando a este Worker
  // con su secreto), no solo el texto.
  const cuerpo = cuerpoActualizacion({
    filas: await cargarFilas(env),
    urlWorker: env.WORKER_URL,
    secretoHerramientas: env.VAPI_WEBHOOK_SECRET,
  });
  const res = await fetch(`https://api.vapi.ai/assistant/${encodeURIComponent(env.VAPI_ASSISTANT_ID)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${env.VAPI_PRIVATE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  if (!res.ok) {
    const detalle = await res.text().catch(() => "");
    throw new Error(`Vapi ${res.status} al actualizar el asistente: ${detalle.slice(0, 200)}`);
  }
  return { actualizado: true };
}
