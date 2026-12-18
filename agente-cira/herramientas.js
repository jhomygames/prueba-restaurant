/**
 * Herramientas de Cira: pocas y estrechas.
 *
 * Regla de diseño («el modelo propone, el servidor decide»):
 *  - Ninguna herramienta lleva el restaurante: lo pone el servidor desde su
 *    entorno. Si el modelo lo manda, validacion.js lo descarta.
 *  - Ninguna herramienta lee datos de otros clientes: buscar, cambiar o anular
 *    exige el código de la reserva, que solo conoce quien la hizo.
 *  - No hay herramientas de texto libre que ejecuten algo (ni SQL, ni URL, ni
 *    "consulta genérica"). Los únicos textos libres (notas, detalle del aviso)
 *    tienen longitud máxima y se guardan como datos.
 *  - La carta, los alérgenos, los horarios y la información del local NO son
 *    herramientas: van en el prompt desde la base de datos (menos latencia).
 *
 * Los nombres coinciden con los de src/services/agente.js para que el Worker
 * pueda reutilizar su lógica de negocio.
 */

/** Los 14 alérgenos de declaración obligatoria (Reglamento UE 1169/2011). */
export const ALERGENOS = [
  "gluten", "crustaceos", "huevos", "pescado", "cacahuetes", "soja", "lacteos",
  "frutos_de_cascara", "apio", "mostaza", "sesamo", "sulfitos", "altramuces", "moluscos",
];

/** Motivos admitidos para avisar al encargado. Enumerados: nada de texto libre. */
export const MOTIVOS_AVISO = ["grupo_grande", "queja", "peticion_cliente", "otro"];

const FECHA = {
  type: "string",
  description:
    "Fecha en formato YYYY-MM-DD, calculada con la fecha actual. También se admite 'hoy', 'mañana', 'pasado mañana' o un día de la semana.",
};
const HORA = { type: "string", description: "Hora en formato HH:mm (24 h), por ejemplo 21:30." };
const PERSONAS = { type: "integer", minimum: 1, maximum: 50, description: "Número de comensales." };
const CODIGO = {
  type: "string",
  description: "Código de la reserva tal y como lo dicta el cliente, formato RES-123456-789.",
};

export const HERRAMIENTAS = [
  {
    name: "check_availability",
    description:
      "Comprueba si hay mesa para una fecha, hora y número de personas. Llámala SIEMPRE antes de prometer una mesa. No reserva nada.",
    parameters: {
      type: "object",
      properties: { date: FECHA, time: HORA, party_size: PERSONAS },
      required: ["date", "time", "party_size"],
      additionalProperties: false,
    },
  },
  {
    name: "create_reservation",
    description:
      "Crea la reserva. Solo después de: comprobar disponibilidad, preguntar por alergias, repetir todos los datos y recibir un sí explícito, y aceptar el aviso de datos. Devuelve un código RES-123456-789 que hay que dictar al cliente.",
    parameters: {
      type: "object",
      properties: {
        date: FECHA,
        time: HORA,
        party_size: PERSONAS,
        customer_name: { type: "string", maxLength: 40, description: "Nombre de pila del cliente." },
        notes: {
          type: "string",
          maxLength: 200,
          description:
            "Alergias, intolerancias, dietas u ocasión, con las palabras del cliente. Vacío si no hay nada.",
        },
        lopd_accepted: {
          type: "boolean",
          description: "true solo si el cliente ha aceptado que se guarden sus datos para gestionar la reserva.",
        },
      },
      required: ["date", "time", "party_size", "customer_name", "lopd_accepted"],
      additionalProperties: false,
    },
  },
  {
    name: "find_reservation",
    description: "Consulta una reserva por su código, sin cambiarla.",
    parameters: {
      type: "object",
      properties: { code: CODIGO },
      required: ["code"],
      additionalProperties: false,
    },
  },
  {
    name: "modify_reservation",
    description:
      "Cambia la fecha, la hora o las personas de una reserva existente, identificada por su código. Lo que no se envíe se mantiene. Si no hay sitio en el horario nuevo, la reserva original sigue en pie.",
    parameters: {
      type: "object",
      properties: { code: CODIGO, new_date: FECHA, new_time: HORA, new_party_size: PERSONAS },
      required: ["code"],
      additionalProperties: false,
    },
  },
  {
    name: "cancel_reservation",
    description: "Anula una reserva identificada por su código. Confirma con el cliente antes de llamarla.",
    parameters: {
      type: "object",
      properties: { code: CODIGO },
      required: ["code"],
      additionalProperties: false,
    },
  },
  {
    name: "notify_staff",
    description:
      "Deja un aviso al encargado del restaurante: grupos de 10 o más, quejas, o una petición que no puedes resolver. No transfiere la llamada.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", enum: MOTIVOS_AVISO, description: "Motivo del aviso." },
        details: { type: "string", maxLength: 200, description: "Resumen breve, sin datos personales." },
      },
      required: ["reason"],
      additionalProperties: false,
    },
  },
];

export const NOMBRES = HERRAMIENTAS.map((h) => h.name);

/** Formato de la API de Anthropic (tool use), para el simulador de texto. */
export function paraAnthropic() {
  return HERRAMIENTAS.map((h) => ({
    name: h.name,
    description: h.description,
    input_schema: h.parameters,
  }));
}

/**
 * Formato de Vapi (model.tools). Cada herramienta apunta a /vapi/tools del
 * Worker con el secreto compartido. Se añade la herramienta nativa endCall
 * para que Cira pueda colgar ante abuso o spam.
 *
 * @param {{ urlHerramientas: string, secreto: string, timeoutSeconds?: number }} opciones
 */
export function paraVapi({ urlHerramientas, secreto, timeoutSeconds = 8 }) {
  const servidor = {
    url: urlHerramientas,
    timeoutSeconds,
    headers: { "x-vapi-secret": secreto },
  };
  return [
    ...HERRAMIENTAS.map((h) => ({
      type: "function",
      async: false,
      function: { name: h.name, description: h.description, parameters: h.parameters },
      server: servidor,
      // Solo si el Worker tarda: una frase de relleno en vez de silencio.
      // Con el Worker en Cloudflare no debería oírse casi nunca.
      messages: [
        { type: "request-response-delayed", content: "Un segundito, que lo estoy mirando.", timingMilliseconds: 1500 },
        { type: "request-failed", content: "Perdona, el sistema no me responde ahora mismo." },
      ],
    })),
    { type: "endCall" },
  ];
}
