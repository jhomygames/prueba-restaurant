/**
 * Análisis de la latencia de una llamada de Vapi, turno a turno.
 *
 * Lee artifact.performanceMetrics.turnLatencies del objeto de llamada
 * (GET /call/:id). Cada entrada trae, en milisegundos:
 *  - transcriberLatency: de la última voz del visitante al texto transcrito
 *  - endpointingLatency: del texto a que Vapi decide que el turno ha acabado
 *  - modelLatency: hasta el primer token de Claude
 *  - voiceLatency: del primer token al primer audio de la voz
 *  - turnLatency: de la última voz del visitante a que empieza a sonar Cira
 *    (no es la suma de las anteriores)
 * Son medidas en los servidores de Vapi: no incluyen red ni reproducción en el
 * navegador, que suman unos 100-300 ms más.
 */

export const OBJETIVO_MS = { bueno: 1500, maximo: 2000 };

const CAMPOS = ["transcriberLatency", "endpointingLatency", "modelLatency", "voiceLatency", "turnLatency"];

function percentil(valores, p) {
  if (valores.length === 0) return null;
  const v = [...valores].sort((a, b) => a - b);
  const i = Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1);
  return v[Math.max(0, i)];
}

/**
 * @param {object} llamada  objeto de GET /call/:id
 * @returns {{ turnos: object[], resumen: object, veredicto: string }}
 */
export function analizarLatencia(llamada) {
  const pm = llamada?.artifact?.performanceMetrics || {};
  const entradas = Array.isArray(pm.turnLatencies) ? pm.turnLatencies : [];

  const turnos = entradas.map((e, i) => {
    const sinMedir = new Set(Array.isArray(e.unmeasured) ? e.unmeasured : []);
    const fila = { turno: i + 1 };
    for (const c of CAMPOS) fila[c] = sinMedir.has(c) ? null : Number(e[c] ?? 0);
    return fila;
  });

  const resumen = {};
  for (const c of CAMPOS) {
    const v = turnos.map((t) => t[c]).filter((x) => x !== null && Number.isFinite(x));
    resumen[c] = {
      mediana: percentil(v, 50),
      p90: percentil(v, 90),
      max: v.length ? Math.max(...v) : null,
      n: v.length,
    };
  }

  const inicio = llamada?.startedAt ? Date.parse(llamada.startedAt) : NaN;
  const fin = llamada?.endedAt ? Date.parse(llamada.endedAt) : NaN;
  resumen.duracionSegundos = Number.isFinite(inicio) && Number.isFinite(fin) ? Math.round((fin - inicio) / 1000) : null;
  resumen.coste = typeof llamada?.cost === "number" ? llamada.cost : null;
  resumen.costePorMinuto =
    resumen.coste !== null && resumen.duracionSegundos ? +(resumen.coste / (resumen.duracionSegundos / 60)).toFixed(4) : null;
  resumen.motivoFin = llamada?.endedReason || null;

  const med = resumen.turnLatency.mediana;
  const p90 = resumen.turnLatency.p90;
  let veredicto;
  if (med === null) veredicto = "SIN_DATOS: la llamada no trae turnLatencies (¿llamada vacía o demasiado corta?)";
  else if (med <= OBJETIVO_MS.bueno && p90 <= OBJETIVO_MS.maximo) veredicto = "CUMPLE: mediana ≤ 1,5 s y p90 ≤ 2 s";
  else if (med <= OBJETIVO_MS.maximo) veredicto = "JUSTO: mediana ≤ 2 s pero hay turnos lentos; probar otro perfil";
  else veredicto = "NO_CUMPLE: mediana > 2 s; mirar qué etapa domina";

  // Qué etapa pesa más, para saber qué tocar.
  const etapas = ["transcriberLatency", "endpointingLatency", "modelLatency", "voiceLatency"]
    .map((c) => [c, resumen[c].mediana ?? 0])
    .sort((a, b) => b[1] - a[1]);
  resumen.etapaDominante = med === null ? null : etapas[0][0];

  return { turnos, resumen, veredicto };
}

/** Tabla de texto para la consola. */
export function tablaLatencia({ turnos, resumen, veredicto }) {
  const cab = ["turno", "transcr.", "fin turno", "modelo", "voz", "TOTAL"];
  const fmt = (x) => (x === null || x === undefined ? "—" : String(Math.round(x)));
  const filas = turnos.map((t) => [
    t.turno, fmt(t.transcriberLatency), fmt(t.endpointingLatency), fmt(t.modelLatency), fmt(t.voiceLatency), fmt(t.turnLatency),
  ]);
  const pie = (k, etiqueta) => [
    etiqueta,
    fmt(resumen.transcriberLatency[k]), fmt(resumen.endpointingLatency[k]), fmt(resumen.modelLatency[k]),
    fmt(resumen.voiceLatency[k]), fmt(resumen.turnLatency[k]),
  ];
  const todas = [cab, ...filas, pie("mediana", "mediana"), pie("p90", "p90")];
  const anchos = cab.map((_, i) => Math.max(...todas.map((f) => String(f[i]).length)));
  const linea = (f) => f.map((c, i) => String(c).padStart(anchos[i])).join("  ");
  return [
    "Latencia por turno (ms, medida en Vapi)",
    linea(cab),
    ...filas.map(linea),
    "-".repeat(anchos.reduce((a, b) => a + b + 2, 0)),
    linea(todas[todas.length - 2]),
    linea(todas[todas.length - 1]),
    "",
    `Duración: ${resumen.duracionSegundos ?? "—"} s · Coste: ${resumen.coste ?? "—"} $ · Coste/min: ${resumen.costePorMinuto ?? "—"} $ · Fin: ${resumen.motivoFin ?? "—"}`,
    `Etapa que más pesa: ${resumen.etapaDominante ?? "—"}`,
    `Veredicto: ${veredicto}`,
  ].join("\n");
}
