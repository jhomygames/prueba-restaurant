/**
 * Sesión de demo del panel: «entrar como demo».
 *
 * No hay usuarios ni contraseñas: tras pasar Turnstile, el visitante recibe un
 * token firmado por el Worker que solo vale para el restaurante ficticio y
 * caduca en dos horas. Va en la cabecera Authorization, nunca en cookies: así
 * no le afecta el bloqueo de cookies de terceros (el panel y el Worker están en
 * dominios distintos) y no hace falta `credentials` en CORS.
 */

import registry from "../../src/services/repo/restaurantes.js";
import { firmar, verificar, idAleatorio } from "./jwt.js";

const TTL_SESION_SEG = 2 * 60 * 60;

export async function localDemo(env) {
  const local = await registry.porSlug(env.DEMO_RESTAURANTE);
  if (!local) throw new Error(`No existe el restaurante de demo «${env.DEMO_RESTAURANTE}» en Supabase.`);
  return local;
}

export async function crearSesion(env, ip) {
  const ahora = Math.floor(Date.now() / 1000);
  const sid = idAleatorio(12);
  const token = await firmar(
    { tipo: "demo", sid, restaurante: env.DEMO_RESTAURANTE, iat: ahora, exp: ahora + TTL_SESION_SEG },
    env.DEMO_JWT_SECRET
  );
  return { token, sid, caduca: ahora + TTL_SESION_SEG };
}

/**
 * Devuelve la sesión si el token es válido y es de ESTE restaurante de demo.
 * El restaurante nunca sale de la petición: si el token dice otro, no vale.
 */
export async function leerSesion(request, env) {
  const cab = request.headers.get("Authorization") || "";
  const token = cab.startsWith("Bearer ") ? cab.slice(7) : null;
  const p = await verificar(token, env.DEMO_JWT_SECRET);
  if (!p || p.tipo !== "demo" || p.restaurante !== env.DEMO_RESTAURANTE) return null;
  return p;
}
