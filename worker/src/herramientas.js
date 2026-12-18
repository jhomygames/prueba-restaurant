/**
 * Ejecutor de las herramientas de Cira, común a la voz (Vapi) y al simulador
 * de texto. «El modelo propone, el servidor decide»:
 *
 *   1. validación estricta con agente-cira (fechas, tamaño de grupo, longitud
 *      de notas, campos desconocidos descartados);
 *   2. topes por conversación de agente-cira/limites.js, con los contadores en
 *      el Guardian para que valgan entre instancias del Worker;
 *   3. solo entonces, la lógica de siempre de src/services/agente.js sobre
 *      Supabase. El restaurante sale del entorno, nunca del modelo.
 */

import agente from "../../src/services/agente.js";
import registry from "../../src/services/repo/restaurantes.js";
import { validar } from "../../agente-cira/index.js";

/** Herramienta de Cira → herramienta de agente.js, con argumentos ya validados. */
const TRADUCCION = {
  check_availability: (a) => ["check_availability", { date: a.date, time: a.time, party_size: a.party_size }],
  create_reservation: (a) => [
    "create_reservation",
    {
      date: a.date,
      time: a.time,
      party_size: a.party_size,
      customer_name: a.customer_name,
      notes: a.notes || "",
      lopd: a.lopd_accepted === true,
    },
  ],
  modify_reservation: (a) => [
    "modify_reservation",
    { code: a.code, new_date: a.new_date, new_time: a.new_time, new_party_size: a.new_party_size },
  ],
  cancel_reservation: (a) => ["cancel_reservation", { code: a.code }],
  // Solo por código: buscar por nombre o teléfono sería leer reservas ajenas.
  find_reservation: (a) => ["find_reservation", { code: a.code }],
  notify_staff: (a) => ["transfer_to_human", { reason: a.details ? `${a.reason}: ${a.details}` : a.reason }],
};

/**
 * Ejecuta una herramienta. `idConversacion` es el call.id de Vapi o el id de
 * sesión del simulador. Devuelve el resultado para el modelo; si trae
 * `colgar: true`, quien llama debe terminar la conversación.
 */
export async function ejecutarHerramienta(env, { nombre, args, idConversacion, canal }) {
  const local = await registry.porSlug(env.DEMO_RESTAURANTE);
  if (!local) return { ok: false, codigo: "ERROR_SISTEMA", mensaje: "Ahora mismo no puedo acceder a las reservas." };

  const v = validar(nombre, args, { zona: local.zonaHoraria || "Europe/Madrid" });
  if (v.sospechoso) console.warn(`[herramientas] argumentos sospechosos en ${nombre} (${idConversacion})`);

  if (!v.ok) {
    // Un grupo grande no es un error: lo atiende una persona. Se deja el aviso
    // al encargado en la bandeja, como haría agente.js.
    if (v.grupoGrande) {
      await agente
        .ejecutar("transfer_to_human", { reason: `grupo_grande: ${v.personas || "10+"} personas` }, { restaurante: local, channel: canal })
        .catch((err) => console.error("[herramientas] aviso de grupo grande fallido:", err.message));
    }
    return { ok: false, codigo: v.codigo, mensaje: v.mensaje };
  }
  if (!TRADUCCION[nombre]) return { ok: false, codigo: "HERRAMIENTA_DESCONOCIDA", mensaje: "Eso no lo puedo hacer." };

  // Tope por conversación, contado solo para llamadas bien formadas: un
  // intento mal formado no gasta el cupo de la persona.
  const guardian = env.GUARDIAN.get(env.GUARDIAN.idFromName("global"));
  const tope = await guardian.usarHerramienta(idConversacion, nombre);
  if (!tope.ok) return { ok: false, codigo: tope.codigo, mensaje: tope.mensaje, colgar: tope.colgar === true };

  const [nombreAgente, argsAgente] = TRADUCCION[nombre](v.args);
  return agente.ejecutar(nombreAgente, argsAgente, { restaurante: local, channel: canal });
}
