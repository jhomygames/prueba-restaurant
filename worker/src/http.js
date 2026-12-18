/**
 * Respuestas JSON y utilidades de petición comunes a todas las rutas.
 */

export function json(cuerpo, estado = 200, cabeceras = {}) {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...cabeceras,
    },
  });
}

/** Error con código para el panel y frase en castellano para quien está delante. */
export function error(estado, codigo, mensaje, extra = {}) {
  return json({ error: codigo, ...(mensaje ? { mensaje } : {}), ...extra }, estado);
}

/**
 * IP del visitante. Detrás de Cloudflare la da `CF-Connecting-IP` y no se puede
 * falsificar desde fuera; en `wrangler dev` no existe y se usa una fija.
 */
export function ipDe(request) {
  return request.headers.get("CF-Connecting-IP") || "127.0.0.1";
}

const MAX_CUERPO = 32 * 1024;

/**
 * Lee el cuerpo JSON con tope de tamaño. Un cuerpo enorme no debe llegar a
 * JSON.parse: en Workers Free hay 10 ms de CPU por petición.
 */
export async function leerJson(request) {
  const texto = await request.text();
  if (texto.length > MAX_CUERPO) {
    const e = new Error("cuerpo_demasiado_grande");
    e.estado = 413;
    throw e;
  }
  if (!texto) return {};
  try {
    const v = JSON.parse(texto);
    return v && typeof v === "object" ? v : {};
  } catch {
    const e = new Error("json_invalido");
    e.estado = 400;
    throw e;
  }
}

/** Comparación en tiempo constante, para secretos compartidos. */
export function igualSeguro(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let dif = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) dif |= (ea[i] || 0) ^ (eb[i] || 0);
  return dif === 0;
}

export const entero = (v, defecto) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : defecto;
};
