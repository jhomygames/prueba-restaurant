/**
 * Herramienta de Cira → herramienta de src/services/agente.js.
 *
 * Cira expone un juego reducido de herramientas (sin teléfono, búsqueda solo
 * por código, avisos con motivo cerrado). La lógica de reservas de siempre vive
 * en agente.js con otros nombres y argumentos; esta tabla los traduce una vez
 * que validar() ha dado el visto bueno. La usan el Worker de la demo y el
 * simulador del servidor Express.
 */

export const TRADUCCION = {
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

/** Devuelve [nombreAgente, argsAgente] o null si la herramienta no existe. */
export function traducirParaAgente(nombre, argsValidados) {
  const t = TRADUCCION[nombre];
  return t ? t(argsValidados) : null;
}
