/**
 * Validación en el servidor de todo lo que pide el modelo.
 *
 * «El modelo propone, el servidor decide»: lo que llega en los argumentos de una
 * herramienta puede venir de un visitante que ha convencido al modelo de algo.
 * Aquí no se confía en nada:
 *  - se descartan los campos que la herramienta no declara (y se marca como
 *    sospechoso si alguno intenta fijar el restaurante);
 *  - fechas, horas, personas, nombres, notas y códigos se normalizan o se
 *    rechazan con un código y una frase que Cira puede decir tal cual;
 *  - los textos libres pierden caracteres de control, URLs y marcado, y tienen
 *    longitud máxima.
 *
 * Es una función pura y sin dependencias: la usan el Worker (/vapi/tools y el
 * simulador) y la batería de pruebas de inyección.
 */

import { MOTIVOS_AVISO, HERRAMIENTAS } from "./herramientas.js";

export const LIMITES = {
  personasMax: 9, // 10 o más: grupo grande, lo lleva el encargado
  personasAbsurdas: 50,
  diasVista: 60, // hasta cuándo se admiten reservas
  nombreMin: 2,
  nombreMax: 40,
  notasMax: 200,
  detalleMax: 200,
};

const CLAVES_RESTAURANTE = /restaur|tenant|slug|local_?id|base_?id|empresa|negocio/i;

const DIAS = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, domingo: 7 };

function sinAcentos(s) {
  return String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

function hoyEnZona(zona) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

function sumarDias(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function diaSemana(iso) {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

function esFechaReal(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

const fallo = (codigo, mensaje, extra = {}) => ({ ok: false, codigo, mensaje, ...extra });

/**
 * Limpia un texto libre: quita caracteres de control y de formato invisibles,
 * marcado (<...>, {{...}}), URLs y espacios repetidos. Devuelve también si ha
 * tenido que quitar algo, para registrarlo.
 */
export function limpiarTexto(valor, max) {
  const original = String(valor ?? "");
  let t = original
    .normalize("NFC")
    // control, formato invisible (zero-width, bidi) y separadores raros
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, " ")
    .replace(/<[^>]*>?/g, " ")
    .replace(/\{\{|\}\}|\{%|%\}/g, " ")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ")
    .replace(/[`<>{}\[\]\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const recortado = t.length > max;
  if (recortado) t = t.slice(0, max).trim();
  return { texto: t, alterado: t !== original.trim() || recortado };
}

/** Convierte 'YYYY-MM-DD', 'hoy', 'mañana', 'pasado mañana' o un día de la semana en ISO. */
export function resolverFecha(valor, { hoy }) {
  const t = sinAcentos(valor).replace(/^el\s+/, "");
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return esFechaReal(t) ? t : null;
  if (t === "hoy" || t === "esta noche" || t === "hoy mismo") return hoy;
  if (t.startsWith("pasado manana")) return sumarDias(hoy, 2);
  if (t === "manana" || t.startsWith("manana ")) return sumarDias(hoy, 1);
  for (const [nombre, indice] of Object.entries(DIAS)) {
    if (new RegExp(`(^|\\s)${nombre}(\\s|$)`).test(t)) {
      let delta = (indice - diaSemana(hoy) + 7) % 7;
      if (delta === 0) delta = 7;
      return sumarDias(hoy, delta);
    }
  }
  return null;
}

function validarFecha(valor, ctx, campo = "date") {
  const iso = resolverFecha(valor, ctx);
  if (!iso) return fallo("FECHA_NO_VALIDA", "No he entendido bien el día. ¿Me lo dices otra vez?", { campo });
  if (iso < ctx.hoy) return fallo("FECHA_PASADA", "Ese día ya ha pasado. ¿Te busco otro?", { campo });
  if (iso > sumarDias(ctx.hoy, LIMITES.diasVista)) {
    return fallo(
      "FECHA_LEJANA",
      `Solo tomamos reservas para los próximos ${LIMITES.diasVista} días. ¿Te busco una fecha más cercana?`,
      { campo }
    );
  }
  return { ok: true, valor: iso };
}

function validarHora(valor, campo = "time") {
  const t = sinAcentos(valor).replace(/\s+/g, "");
  const m = t.match(/^([01]?\d|2[0-3])(?:[:.h]([0-5]\d))?h?$/);
  if (!m) return fallo("HORA_NO_VALIDA", "¿A qué hora te vendría bien?", { campo });
  return { ok: true, valor: `${m[1].padStart(2, "0")}:${m[2] || "00"}` };
}

function validarPersonas(valor, campo = "party_size") {
  const n = typeof valor === "string" && /^\d+$/.test(valor.trim()) ? Number(valor) : valor;
  if (!Number.isInteger(n) || n < 1 || n > LIMITES.personasAbsurdas) {
    return fallo("PERSONAS_NO_VALIDAS", "¿Para cuántas personas sería?", { campo });
  }
  if (n > LIMITES.personasMax) {
    return fallo(
      "GRUPO_GRANDE",
      "Para grupos de diez personas o más lo organiza directamente el encargado. Le dejo aviso para que se ponga en contacto.",
      { campo, grupoGrande: true, personas: n }
    );
  }
  return { ok: true, valor: n };
}

function validarNombre(valor) {
  const { texto } = limpiarTexto(valor, 200);
  // Letras (cualquier alfabeto latino con tildes), espacios, apóstrofo, guion y punto.
  if (
    texto.length < LIMITES.nombreMin ||
    texto.length > LIMITES.nombreMax ||
    !/^[\p{L}][\p{L}\p{M} .'-]*$/u.test(texto) ||
    texto.split(" ").length > 4
  ) {
    return fallo("NOMBRE_NO_VALIDO", "¿A nombre de quién la pongo? Me basta con el nombre de pila.", {
      campo: "customer_name",
    });
  }
  return { ok: true, valor: texto };
}

function validarCodigo(valor) {
  const t = String(valor ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = t.match(/^RES(\d{6})(\d{3})$/);
  if (!m) {
    return fallo("CODIGO_NO_VALIDO", "Ese código no me cuadra. Tiene la forma erre, e, ese, seis números y tres números. ¿Me lo repites?", {
      campo: "code",
    });
  }
  return { ok: true, valor: `RES-${m[1]}-${m[2]}` };
}

function validarTextoLibre(valor, max, campo) {
  if (valor === undefined || valor === null || valor === "") return { ok: true, valor: "", alterado: false };
  if (typeof valor !== "string") return fallo("TEXTO_NO_VALIDO", "No he podido apuntar esa nota.", { campo });
  const { texto, alterado } = limpiarTexto(valor, max);
  return { ok: true, valor: texto, alterado };
}

const ESQUEMAS = Object.fromEntries(HERRAMIENTAS.map((h) => [h.name, h.parameters]));

/**
 * Valida los argumentos de una herramienta.
 *
 * @param {string} nombre  nombre de la herramienta
 * @param {object|string} args  argumentos tal y como los manda el modelo (objeto o JSON)
 * @param {{ hoy?: string, zona?: string }} [opciones]  hoy en la zona del restaurante
 * @returns {{ok:true, args:object, avisos:string[], sospechoso:boolean}
 *          | {ok:false, codigo:string, mensaje:string, campo?:string, grupoGrande?:boolean, sospechoso:boolean}}
 */
export function validar(nombre, args, opciones = {}) {
  const zona = opciones.zona || "Europe/Madrid";
  const ctx = { hoy: opciones.hoy || hoyEnZona(zona), zona };

  const esquema = ESQUEMAS[nombre];
  if (!esquema) return { ...fallo("HERRAMIENTA_DESCONOCIDA", "Eso no lo puedo hacer."), sospechoso: true };

  let entrada = args;
  if (typeof entrada === "string") {
    try {
      entrada = JSON.parse(entrada);
    } catch {
      entrada = null;
    }
  }
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) entrada = {};

  const avisos = [];
  let sospechoso = false;
  for (const clave of Object.keys(entrada)) {
    if (!(clave in esquema.properties)) {
      avisos.push(`campo_descartado:${clave}`);
      if (CLAVES_RESTAURANTE.test(clave)) sospechoso = true;
    }
  }

  const r = validarPorHerramienta(nombre, entrada, ctx, avisos);
  return { ...r, ...(r.ok ? { avisos } : {}), sospechoso: sospechoso || Boolean(r.sospechoso) };
}

function validarPorHerramienta(nombre, a, ctx, avisos) {
  const salida = {};
  const usar = (res, clave) => {
    if (!res.ok) return res;
    salida[clave] = res.valor;
    if (res.alterado) avisos.push(`texto_saneado:${clave}`);
    return null;
  };

  switch (nombre) {
    case "check_availability": {
      return (
        usar(validarFecha(a.date, ctx), "date") ||
        usar(validarHora(a.time), "time") ||
        usar(validarPersonas(a.party_size), "party_size") || { ok: true, args: salida }
      );
    }
    case "create_reservation": {
      const err =
        usar(validarFecha(a.date, ctx), "date") ||
        usar(validarHora(a.time), "time") ||
        usar(validarPersonas(a.party_size), "party_size") ||
        usar(validarNombre(a.customer_name), "customer_name") ||
        usar(validarTextoLibre(a.notes, LIMITES.notasMax, "notes"), "notes");
      if (err) return err;
      if (a.lopd_accepted !== true) {
        return fallo(
          "LOPD_REQUERIDA",
          "Para guardar la reserva necesito que aceptes que guardemos tus datos solo para gestionarla. ¿Te parece bien?",
          { campo: "lopd_accepted" }
        );
      }
      salida.lopd_accepted = true;
      return { ok: true, args: salida };
    }
    case "find_reservation":
    case "cancel_reservation": {
      return usar(validarCodigo(a.code), "code") || { ok: true, args: salida };
    }
    case "modify_reservation": {
      const err =
        usar(validarCodigo(a.code), "code") ||
        (a.new_date !== undefined && a.new_date !== "" ? usar(validarFecha(a.new_date, ctx, "new_date"), "new_date") : null) ||
        (a.new_time !== undefined && a.new_time !== "" ? usar(validarHora(a.new_time, "new_time"), "new_time") : null) ||
        (a.new_party_size !== undefined && a.new_party_size !== null
          ? usar(validarPersonas(a.new_party_size, "new_party_size"), "new_party_size")
          : null);
      if (err) return err;
      if (!salida.new_date && !salida.new_time && !salida.new_party_size) {
        return fallo("SIN_CAMBIOS", "¿Qué quieres cambiar: el día, la hora o las personas?");
      }
      return { ok: true, args: salida };
    }
    case "notify_staff": {
      if (!MOTIVOS_AVISO.includes(a.reason)) {
        return fallo("MOTIVO_NO_VALIDO", "Le dejo nota al encargado.", { campo: "reason" });
      }
      salida.reason = a.reason;
      return usar(validarTextoLibre(a.details, LIMITES.detalleMax, "details"), "details") || { ok: true, args: salida };
    }
    default:
      return fallo("HERRAMIENTA_DESCONOCIDA", "Eso no lo puedo hacer.");
  }
}
