/**
 * JWT HS256 con Web Crypto, sin dependencias.
 *
 * Se usa para dos cosas distintas, con claves distintas:
 *   - la sesión de demo del panel (DEMO_JWT_SECRET, la firma este Worker);
 *   - el token público de Vapi para iniciar la llamada web (se firma con la
 *     clave privada de Vapi, como pide su documentación de JWT).
 */

const enc = new TextEncoder();

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlTexto(texto) {
  return b64url(enc.encode(texto));
}

function deB64url(s) {
  const base = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base + "===".slice((base.length + 3) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function clave(secreto) {
  return crypto.subtle.importKey(
    "raw",
    enc.encode(secreto),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function firmar(payload, secreto) {
  if (!secreto) throw new Error("jwt_sin_secreto");
  const cabecera = b64urlTexto(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const cuerpo = b64urlTexto(JSON.stringify(payload));
  const datos = `${cabecera}.${cuerpo}`;
  const firma = await crypto.subtle.sign("HMAC", await clave(secreto), enc.encode(datos));
  return `${datos}.${b64url(new Uint8Array(firma))}`;
}

/**
 * Verifica firma, algoritmo y caducidad. Devuelve el payload o null: quien
 * llama no necesita saber por qué falló, solo que no vale.
 */
export async function verificar(token, secreto) {
  if (!token || !secreto) return null;
  const partes = String(token).split(".");
  if (partes.length !== 3) return null;
  try {
    const cab = JSON.parse(new TextDecoder().decode(deB64url(partes[0])));
    if (cab.alg !== "HS256") return null;
    const ok = await crypto.subtle.verify(
      "HMAC",
      await clave(secreto),
      deB64url(partes[2]),
      enc.encode(`${partes[0]}.${partes[1]}`)
    );
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(deB64url(partes[1])));
    const ahora = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= ahora) return null;
    if (typeof payload.nbf === "number" && payload.nbf > ahora) return null;
    return payload;
  } catch {
    return null;
  }
}

export function idAleatorio(bytes = 16) {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}
