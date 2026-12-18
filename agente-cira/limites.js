/**
 * Topes por llamada (anti-spam a nivel de herramientas).
 *
 * Aunque alguien convenza a Cira de reservar veinte mesas, el servidor corta:
 * cada llamada (call.id de Vapi, o id de sesión del simulador) tiene un número
 * máximo de usos por herramienta. Los contadores los guarda el Worker donde
 * quiera (memoria del isolate, KV o Supabase); aquí solo está la regla.
 *
 * Los topes globales (minutos al mes, llamadas simultáneas, cuotas por IP)
 * son del Worker (fase 5) y no viven aquí.
 */

export const TOPES = {
  total: 25,
  check_availability: 10,
  create_reservation: 2,
  modify_reservation: 3,
  cancel_reservation: 3,
  find_reservation: 5,
  notify_staff: 2,
};

/**
 * ¿Se puede ejecutar otra vez esta herramienta en esta llamada?
 *
 * @param {Record<string, number>} contadores  usos ya hechos en esta llamada ({ total, <herramienta>: n })
 * @param {string} nombre
 * @returns {{ok:true} | {ok:false, codigo:string, mensaje:string, colgar:boolean}}
 */
export function comprobarTope(contadores = {}, nombre) {
  const total = contadores.total || 0;
  const usos = contadores[nombre] || 0;
  if (total >= TOPES.total) {
    return {
      ok: false,
      codigo: "TOPE_LLAMADA",
      colgar: true,
      mensaje: "Hemos llegado al máximo de gestiones de esta demo en una llamada. Gracias por probar Cira.",
    };
  }
  const tope = TOPES[nombre];
  if (tope !== undefined && usos >= tope) {
    return {
      ok: false,
      codigo: "TOPE_HERRAMIENTA",
      colgar: false,
      mensaje:
        nombre === "create_reservation"
          ? "En esta demo puedo hacer como mucho dos reservas por llamada. ¿Te ayudo con otra cosa?"
          : "Eso ya lo hemos intentado varias veces en esta llamada. ¿Te ayudo con otra cosa?",
    };
  }
  return { ok: true };
}

/** Devuelve los contadores con un uso más de `nombre` (no muta la entrada). */
export function registrarUso(contadores = {}, nombre) {
  return { ...contadores, total: (contadores.total || 0) + 1, [nombre]: (contadores[nombre] || 0) + 1 };
}
