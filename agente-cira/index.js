/**
 * Punto de entrada del agente Cira. Todo es ESM sin dependencias.
 *
 * Desde el Worker:      import { validar, ... } from "../agente-cira/index.js";
 * Desde Node CommonJS:  const cira = require("../agente-cira/index.js");  (Node >= 22.12)
 */

import { construirConocimiento } from "./conocimiento.js";
import { construirPrompt } from "./prompt.js";

export { HERRAMIENTAS, NOMBRES, ALERGENOS, MOTIVOS_AVISO, paraAnthropic, paraVapi } from "./herramientas.js";
export { validar, limpiarTexto, resolverFecha, LIMITES } from "./validacion.js";
export { TOPES, comprobarTope, registrarUso } from "./limites.js";
export { construirConocimiento, codigoAlergeno, TOPES_CONOCIMIENTO } from "./conocimiento.js";
export { construirPrompt, primerMensaje, CANARIO, VERSION_PROMPT } from "./prompt.js";
export { construirAsistente, cuerpoActualizacion, revisarAsistente, PERFILES, MODELO, VOZ_POR_DEFECTO } from "./asistente.js";
export { TRADUCCION, traducirParaAgente } from "./traduccion.js";

/**
 * Prompt del canal de texto (simulador de llamada y WhatsApp simulado), a
 * partir de las filas de la base. `ahora` lo formatea el servidor en la zona
 * del restaurante.
 */
export function promptTexto(filas, ahora) {
  const zona = filas?.restaurante?.zona_horaria || "Europe/Madrid";
  const momento =
    ahora ||
    new Intl.DateTimeFormat("es-ES", {
      timeZone: zona, weekday: "long", year: "numeric", month: "long", day: "numeric",
      hour: "2-digit", minute: "2-digit",
    }).format(new Date());
  return construirPrompt({
    conocimiento: construirConocimiento(filas).texto,
    nombreRestaurante: filas?.restaurante?.nombre,
    canal: "texto",
    ahora: momento,
  });
}
