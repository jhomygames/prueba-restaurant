/**
 * CORS con lista cerrada de orígenes.
 *
 * El panel vive en la web del dueño (Firebase Hosting) y este Worker en otro
 * dominio, así que el navegador exige CORS. Reglas (docs/PLAN.md):
 *   - solo los orígenes de ALLOWED_ORIGINS, comparados exactos;
 *   - nunca `Access-Control-Allow-Origin: *`;
 *   - sin cookies ni `credentials`: la sesión va en la cabecera Authorization.
 */

const METODOS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
const CABECERAS = "Authorization, Content-Type";

export function origenesPermitidos(env) {
  return String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter((o) => o && o !== "*");
}

/** Devuelve el origen si está en la lista, o null. */
export function origenValido(request, env) {
  const origen = request.headers.get("Origin");
  if (!origen) return null;
  return origenesPermitidos(env).includes(origen) ? origen : null;
}

export function cabecerasCors(origen) {
  if (!origen) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Methods": METODOS,
    "Access-Control-Allow-Headers": CABECERAS,
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

/** Respuesta al OPTIONS previo. Un origen fuera de la lista recibe 403 sin cabeceras. */
export function preflight(request, env) {
  const origen = origenValido(request, env);
  if (!origen) return new Response(null, { status: 403, headers: { Vary: "Origin" } });
  return new Response(null, { status: 204, headers: cabecerasCors(origen) });
}

/** Añade las cabeceras CORS a una respuesta ya construida. */
export function conCors(respuesta, origen) {
  const r = new Response(respuesta.body, respuesta);
  for (const [k, v] of Object.entries(cabecerasCors(origen))) r.headers.set(k, v);
  return r;
}
