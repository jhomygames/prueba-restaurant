# Escaparate: Cira dentro de la web del dueño (Firebase Hosting, ruta `/cira`)

Fase 7 de `docs/PLAN.md`. El panel de Cira es una web estática que se copia dentro
del sitio actual del dueño, en Firebase Hosting; el backend sigue en el Worker de
Cloudflare (`worker/`). Firebase no puede hacer de proxy a una URL externa, así que
son **dos orígenes**: CORS cerrado en el Worker y token en `Authorization`.

> Nada de esto se ha desplegado todavía: hace falta acceso al repo o al proyecto de
> Firebase de la web del dueño (decisión pendiente n.º 5 del plan).

## 1. Empaquetar

```bash
cp app/.env.demo.example app/.env.demo   # rellenar: URL del Worker, clave pública de Turnstile, vídeo
bash escaparate/empaquetar.sh
```

El script compila con `base: /cira/`, comprueba que el paquete no lleva nada que
parezca un secreto, mide su peso (hoy ~1 MB; el SDK de Vapi va en un trozo aparte que
solo se descarga al llamar) y genera `escaparate/salida/firebase.cira.json` con el
hash CSP del único script en línea del panel (el del tema claro/oscuro).

## 2. Copiar al repo de la web

```
<repo-de-la-web>/
  firebase.json
  public/
    index.html          ← la web actual, sin tocar
    cira/               ← contenido de escaparate/salida/cira/
```

`firebase deploy` sustituye el sitio entero: **solo el repo de la web despliega**.
Cira nunca hace `firebase deploy` por su cuenta.

## 3. Mezclar `firebase.json`

Dentro de `hosting`:

- `rewrites`: añadir `{ "source": "/cira/**", "destination": "/cira/index.html" }`
  **antes** de cualquier regla general tipo `"**" → "/index.html"` de la web (Firebase
  aplica la primera que coincide).
- `headers`: añadir los tres bloques de `firebase.cira.json` (CSP y cabeceras de
  seguridad para `/cira/**`, caché larga para `/cira/assets/**`, sin caché para el
  `index.html`).

La CSP solo deja hablar al panel con: el propio sitio, el Worker, Vapi y Daily (su
WebRTC), Turnstile, Google Fonts y el vídeo de respaldo. El micrófono queda permitido
solo para el propio origen (`Permissions-Policy: microphone=(self)`).

**Ajuste con la primera llamada real**: los dominios de Vapi/Daily están puestos según
su documentación. Al hacer la primera llamada desde `/cira`, abrir la consola del
navegador: si aparece «Refused to connect/load … Content Security Policy», añadir ese
dominio en `escaparate/generar-firebase.mjs` y volver a empaquetar. Si Daily pide
`'wasm-unsafe-eval'` (filtro de ruido), se añade a `script-src`.

## 4. Desplegar (lo hace el dueño o su CI)

```bash
cd <repo-de-la-web>
firebase deploy --only hosting
```

Opcional: una GitHub Action en el repo de la web que descargue `cira.tar.gz` de una
release de Cira y lo descomprima en `public/cira/` antes de desplegar.

## 5. Lista de orígenes: tres sitios que hay que tocar a la vez

Cada vez que cambie el dominio (primero `<proyecto>.web.app`, luego el definitivo):

| Dónde | Qué | Formato |
|---|---|---|
| Worker (`worker/wrangler.toml`, `ALLOWED_ORIGINS`) | CORS de `/api/*` | `https://<proyecto>.web.app,https://<proyecto>.firebaseapp.com,https://<dominio>` |
| Vapi → clave pública → *Allowed origins* | Llamada web | esquema + host, sin ruta |
| Cloudflare Turnstile → widget → *Hostnames* | Anti-bots | solo host (máx. 10 en el plan gratuito) |

Y en `app/.env.demo` nada cambia salvo que el Worker pase a `api.<dominio>`.

## 6. Comprobación después de desplegar

- [ ] `https://<sitio>/cira/` carga el login de demo y Turnstile.
- [ ] Recargar en `https://<sitio>/cira/agenda` no da 404 (rewrite).
- [ ] La web principal del dueño sigue igual (sus rutas no pasan por `/cira`).
- [ ] «Escribir a Cira» responde y una reserva aparece en el plano.
- [ ] «Llamar a Cira»: aviso → casilla → Turnstile → permiso de micrófono → llamada.
- [ ] Sin minutos de voz (`VOZ_MINUTOS_MES=0` en el Worker), se ve el vídeo.
- [ ] Consola del navegador sin errores de CSP.
- [ ] `curl -I https://<sitio>/cira/` muestra la CSP y `Permissions-Policy`.
