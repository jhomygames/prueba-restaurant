/**
 * Verificación de Turnstile en el servidor.
 *
 * El widget del navegador entrega un token de un solo uso; aquí se comprueba
 * contra Cloudflare con la clave secreta, la IP del visitante y el hostname
 * esperado. Sin esto, el CAPTCHA sería decorativo.
 */

const URL_VERIFICAR = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verificarTurnstile(env, token, ip, { accion } = {}) {
  if (!env.TURNSTILE_SECRET_KEY) return { ok: false, motivo: "turnstile_no_configurado" };
  if (!token || typeof token !== "string" || token.length > 2048) {
    return { ok: false, motivo: "turnstile_falta" };
  }

  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET_KEY);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);

  let datos;
  try {
    // TURNSTILE_VERIFY_URL solo existe para las pruebas locales (un servidor
    // falso en localhost). En producción no se define y se usa la oficial.
    const res = await fetch(env.TURNSTILE_VERIFY_URL || URL_VERIFICAR, { method: "POST", body: form });
    datos = await res.json();
  } catch (err) {
    console.error("[turnstile] no se pudo verificar:", err.message);
    return { ok: false, motivo: "turnstile_error" };
  }

  if (!datos.success) return { ok: false, motivo: "turnstile_invalido", codigos: datos["error-codes"] || [] };

  // Si se configuran hostnames esperados, el token tiene que venir de uno de
  // ellos: evita que alguien reutilice el widget en otra web.
  const esperados = String(env.TURNSTILE_HOSTNAMES || "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  if (esperados.length && !esperados.includes(datos.hostname)) {
    return { ok: false, motivo: "turnstile_hostname" };
  }
  if (accion && datos.action && datos.action !== accion) {
    return { ok: false, motivo: "turnstile_accion" };
  }
  return { ok: true };
}
