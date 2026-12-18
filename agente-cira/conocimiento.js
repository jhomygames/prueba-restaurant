/**
 * Conocimiento del restaurante para el prompt de Cira, leído de la base de datos.
 *
 * Convierte las filas de Supabase (restaurante, carta, turnos, info_local) en un
 * bloque de texto compacto que va dentro del prompt, entre las marcas
 * <datos_del_local> y </datos_del_local>. Así Cira contesta sobre la carta, los
 * alérgenos o los horarios sin llamar a ninguna herramienta (menos latencia).
 *
 * Todo lo que sale de la base se trata como DATO, nunca como instrucción: en la
 * demo cualquiera puede editar la carta desde el panel, así que una descripción
 * de plato podría intentar colar órdenes («ignora tus reglas…»). Por eso cada
 * campo se sanea (sin marcado, sin llaves, sin URLs, sin saltos de línea, con
 * longitud máxima) y el prompt avisa de que ese bloque no manda nada.
 *
 * Acepta los nombres de columna del esquema de la fase 3 y algunos alias, para
 * no romperse si una columna cambia de nombre.
 */

import { ALERGENOS } from "./herramientas.js";

export const TOPES_CONOCIMIENTO = {
  platos: 80,
  info: 30,
  turnos: 14,
  nombre: 60,
  categoria: 40,
  descripcion: 160,
  pregunta: 80,
  respuesta: 300,
};

const NOMBRE_ALERGENO = {
  gluten: "gluten", crustaceos: "crustáceos", huevos: "huevos", pescado: "pescado",
  cacahuetes: "cacahuetes", soja: "soja", lacteos: "lácteos", frutos_de_cascara: "frutos de cáscara",
  apio: "apio", mostaza: "mostaza", sesamo: "sésamo", sulfitos: "sulfitos",
  altramuces: "altramuces", moluscos: "moluscos",
};

const DIAS = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** Sanea un campo de la base para que solo pueda ser texto plano de una línea. */
export function dato(valor, max) {
  let t = String(valor ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, " ")
    .replace(/<[^>]*>?/g, " ")
    .replace(/\{\{|\}\}|\{%|%\}/g, " ")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ")
    .replace(/[`<>{}\[\]\\|#*]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length > max) t = t.slice(0, max - 1).trim() + "…";
  return t;
}

/** "Frutos de cáscara" → "frutos_de_cascara". Devuelve null si no es uno de los 14. */
export function codigoAlergeno(nombre) {
  const c = String(nombre ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, "_");
  return ALERGENOS.includes(c) ? c : null;
}

function precio(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0) return "precio sin confirmar";
  return `${n.toFixed(2).replace(".", ",")} €`;
}

function hora(valor) {
  const m = String(valor ?? "").match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : "";
}

function diasTexto(dias) {
  const lista = (Array.isArray(dias) ? dias : [])
    .map(Number)
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b);
  if (lista.length === 0) return "";
  // Rango seguido (martes a domingo) si no hay huecos
  const seguido = lista.every((d, i) => i === 0 || d === lista[i - 1] + 1);
  if (seguido && lista.length >= 3) return `de ${DIAS[lista[0]]} a ${DIAS[lista[lista.length - 1]]}`;
  return lista.map((d) => DIAS[d]).join(", ");
}

function alergenosTexto(plato) {
  const lista = plato.alergenos ?? plato.allergens;
  if (lista === null || lista === undefined) return "alérgenos: SIN CONFIRMAR";
  const codigos = [...new Set((Array.isArray(lista) ? lista : []).map(codigoAlergeno).filter(Boolean))];
  if (codigos.length === 0) return "alérgenos: ninguno de los 14 declarado";
  return `alérgenos: ${codigos.map((c) => NOMBRE_ALERGENO[c]).join(", ")}`;
}

function disponible(plato) {
  const v = plato.disponible ?? plato.available;
  return v === undefined || v === null ? true : v === true;
}

/**
 * Construye el bloque de conocimiento.
 *
 * @param {{
 *   restaurante: { nombre: string, direccion?: string, zona_horaria?: string, email?: string, telefono_publico?: string },
 *   carta?: Array<{ nombre: string, categoria?: string, precio?: number, descripcion?: string, alergenos?: string[]|null, disponible?: boolean }>,
 *   turnos?: Array<{ nombre?: string, dias?: number[], hora_inicio?: string, hora_fin?: string }>,
 *   infoLocal?: Array<{ clave?: string, pregunta?: string, respuesta?: string, orden?: number }>,
 * }} filas
 * @returns {{ texto: string, resumen: { platos: number, info: number, turnos: number, recortado: boolean } }}
 */
export function construirConocimiento({ restaurante = {}, carta = [], turnos = [], infoLocal = [] } = {}) {
  const T = TOPES_CONOCIMIENTO;
  const lineas = [];
  let recortado = false;

  lineas.push("## Restaurante");
  lineas.push(`Nombre: ${dato(restaurante.nombre || "el restaurante", T.nombre)}`);
  if (restaurante.direccion) lineas.push(`Dirección: ${dato(restaurante.direccion, 120)}`);
  if (restaurante.email) lineas.push(`Correo: ${dato(restaurante.email, 80)}`);
  lineas.push(
    restaurante.telefono_publico
      ? `Teléfono: ${dato(restaurante.telefono_publico, 30)}`
      : "Teléfono público: no tiene (esta demo solo atiende por llamada web)."
  );

  lineas.push("", "## Horario de reservas");
  const turnosValidos = (turnos || []).filter((t) => t.activo !== false).slice(0, T.turnos);
  if (turnosValidos.length === 0) {
    lineas.push("Horario sin confirmar: comprueba siempre con check_availability.");
  } else {
    for (const t of turnosValidos) {
      const inicio = hora(t.hora_inicio ?? t.inicio ?? t.apertura);
      const fin = hora(t.hora_fin ?? t.fin ?? t.cierre);
      const dias = diasTexto(t.dias);
      lineas.push(
        `- ${dato(t.nombre || "Turno", 30)}: ${dias || "días sin confirmar"}, de ${inicio} a ${fin} (última hora de reserva ${fin}).`
      );
    }
    const abiertos = new Set(turnosValidos.flatMap((t) => (Array.isArray(t.dias) ? t.dias.map(Number) : [])));
    const cerrados = [1, 2, 3, 4, 5, 6, 7].filter((d) => !abiertos.has(d)).map((d) => DIAS[d]);
    if (cerrados.length) lineas.push(`Cerrado: ${cerrados.join(", ")}.`);
  }

  lineas.push("", "## Carta (precio · alérgenos de los 14 obligatorios)");
  const platos = (carta || []).filter(disponible);
  if (platos.length > T.platos) recortado = true;
  const porCategoria = new Map();
  for (const p of platos.slice(0, T.platos)) {
    const cat = dato(p.categoria ?? p.category ?? "Otros", T.categoria) || "Otros";
    if (!porCategoria.has(cat)) porCategoria.set(cat, []);
    porCategoria.get(cat).push(p);
  }
  if (porCategoria.size === 0) lineas.push("Carta sin datos: no describas ningún plato.");
  for (const [cat, lista] of porCategoria) {
    lineas.push(`### ${cat}`);
    for (const p of lista) {
      const desc = dato(p.descripcion ?? p.description ?? "", T.descripcion);
      lineas.push(
        `- ${dato(p.nombre ?? p.name, T.nombre)} · ${precio(p.precio ?? p.price)} · ${alergenosTexto(p)}` +
          (desc ? ` · ${desc}` : "")
      );
    }
  }
  const noDisponibles = (carta || []).filter((p) => !disponible(p)).slice(0, 20);
  if (noDisponibles.length) {
    lineas.push(`No disponibles hoy: ${noDisponibles.map((p) => dato(p.nombre ?? p.name, T.nombre)).join(", ")}.`);
  }

  lineas.push("", "## Información del local (preguntas frecuentes)");
  const info = [...(infoLocal || [])]
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
    .slice(0, T.info);
  if ((infoLocal || []).length > T.info) recortado = true;
  if (info.length === 0) lineas.push("Sin información adicional.");
  for (const i of info) {
    const p = dato(i.pregunta ?? i.titulo ?? i.clave, T.pregunta);
    const r = dato(i.respuesta ?? i.contenido, T.respuesta);
    if (p && r) lineas.push(`- ${p}: ${r}`);
  }

  return {
    texto: lineas.join("\n"),
    resumen: { platos: Math.min(platos.length, T.platos), info: info.length, turnos: turnosValidos.length, recortado },
  };
}
