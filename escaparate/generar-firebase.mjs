#!/usr/bin/env node
/**
 * Genera el bloque de firebase.json para /cira: rewrite de la SPA y cabeceras
 * de seguridad (CSP cerrada al Worker, Vapi/Daily, Turnstile y Google Fonts).
 *
 *   node escaparate/generar-firebase.mjs <url-del-worker> <sha256-del-script> [url-del-video]
 *
 * Los dominios de Vapi y Daily están puestos según su documentación; el plan
 * pide fijarlos probando una llamada real (fase 5/7): si la consola del
 * navegador muestra un bloqueo de CSP, se añade aquí el dominio que falte.
 */

const [, , workerArg = "https://cira-demo.CUENTA.workers.dev", hash = "", video = ""] = process.argv;
const worker = new URL(workerArg).origin;

const frameVideo = [];
const mediaVideo = [];
if (/youtu/.test(video)) frameVideo.push("https://www.youtube-nocookie.com");
else if (video) mediaVideo.push(new URL(video).origin);

const csp = {
  "default-src": ["'self'"],
  "script-src": ["'self'", hash && `'${hash}'`, "https://challenges.cloudflare.com", "https://c.daily.co"],
  "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
  "font-src": ["'self'", "https://fonts.gstatic.com"],
  "img-src": ["'self'", "data:", "blob:"],
  "media-src": ["'self'", "blob:", ...mediaVideo],
  "connect-src": [
    "'self'",
    worker,
    "https://api.vapi.ai",
    "wss://*.vapi.ai",
    "https://*.daily.co",
    "wss://*.daily.co",
    "https://challenges.cloudflare.com",
  ],
  "frame-src": ["https://challenges.cloudflare.com", ...frameVideo],
  "worker-src": ["'self'", "blob:"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};
const cadena = Object.entries(csp)
  .map(([k, v]) => `${k} ${v.filter(Boolean).join(" ")}`)
  .join("; ");

const bloque = {
  _comentario:
    "Mezclar dentro de hosting de firebase.json de la web. Las reglas de /cira van ANTES de cualquier rewrite general (** -> /index.html) de la web.",
  rewrites: [{ source: "/cira/**", destination: "/cira/index.html" }],
  headers: [
    {
      source: "/cira/**",
      headers: [
        { key: "Content-Security-Policy", value: cadena },
        { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=()" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    },
    {
      source: "/cira/assets/**",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
    {
      source: "/cira/index.html",
      headers: [{ key: "Cache-Control", value: "no-cache" }],
    },
  ],
};

process.stdout.write(JSON.stringify(bloque, null, 2) + "\n");
