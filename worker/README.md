# Worker de demo de Cira (fase 5)

Backend de la demo pública de Cira en **Cloudflare Workers Free**, contra un
proyecto **Supabase Free solo de demo** con el restaurante ficticio *Bomakafe*.
Sustituye al servidor Express + Railway para la demo (ver `docs/PLAN.md`).

```
Navegador (web del dueño en Firebase Hosting, ruta /cira)
  ├─ /api/*  ──────────────► Worker  ──► Supabase de demo (PostgREST)
  │   CORS con lista cerrada, sesión en Authorization, Turnstile, cuotas
  └─ Vapi Web SDK ──► Vapi (asistente Cira) ──► /vapi/tools y /vapi/eventos del Worker
```

## Qué hace

| Ruta | Para qué | Protección |
|---|---|---|
| `POST /api/demo/sesion` | «Entrar como demo»: sesión de 2 h para Bomakafe | Origen de la lista, Turnstile, 10 sesiones/h por IP |
| `GET /api/voz/estado` | ¿Hay voz ahora? Si no, la web enseña el vídeo | Origen de la lista |
| `POST /api/voz/iniciar` | JWT público de Vapi (2 min, solo Cira y ese origen) + ticket de un solo uso | Origen, Turnstile, cuotas de voz |
| `POST /api/sim/turno` | Un turno de Cira por texto (Claude Haiku 5.5) | Sesión, 40 turnos/h por IP, 400/día en total |
| `/api/tables`, `/floors`, `/decorations`, `/reservations`, `/customers`, `/menu`, `/settings/turnos`, `/info-local`, `/mensajes`, `/settings`, `/auth/me` | API del panel (mismas rutas y formas que `src/routes/staffApi.js`) | Sesión, 120 escrituras/10 min por sesión, topes de filas |
| `POST /vapi/eventos` | Consume el ticket al empezar la llamada; cuenta minutos al terminar | `x-vapi-secret` |
| `POST /vapi/tools` | Herramientas de Cira, validadas por `agente-cira` y ejecutadas por `src/services/agente.js` | `x-vapi-secret` + llamada con ticket válido |
| cron `0 4 * * *` | `demo_reiniciar()` en Supabase, limpieza de contadores y reescritura del prompt de Cira | — |
| `GET /health` | Qué está configurado (nunca valores) | — |

Todo `/api/*` exige un `Origin` de `ALLOWED_ORIGINS` (si no, 403), responde al
`OPTIONS` previo solo a esos orígenes y nunca devuelve `*` ni usa cookies.
Además hay un límite grueso de 120 peticiones/min por IP (binding de rate
limiting de Cloudflare).

### La llamada de voz, paso a paso

1. La web llama a `/api/voz/iniciar` con un token de Turnstile.
2. El Worker comprueba la cuota de la IP (3 llamadas/día), las llamadas en
   vuelo (2 a la vez) y el presupuesto del día, y emite un ticket que caduca en
   2 minutos y un JWT de Vapi con `allowedOrigins=[ese origen]`,
   `allowedAssistantIds=[Cira]` y `allowTransientAssistant=false` (Vapi rechaza
   cualquier override salvo `variableValues`, así que el navegador no puede
   cambiar el prompt, la voz ni la duración máxima).
3. La web hace `new Vapi(token).start(assistantId, { variableValues: { ticket } })`.
4. Vapi avisa a `/vapi/eventos` (status-update `in-progress`). El Worker gasta
   el ticket. Sin ticket, caducado, reutilizado o de otro asistente: cuelga por
   la `controlUrl`.
5. Las herramientas solo responden a llamadas que entraron con ticket.
6. Con el `end-of-call-report` se apuntan los segundos reales.

**Presupuesto**: el crédito de Vapi son 8 $ prepagados sin recarga, así que el
Worker lleva dos topes. `VOZ_MINUTOS_TOTAL` (50 min ≈ 5-6,5 $ a 0,10-0,13 $/min)
es el total desde el despliegue y no se renueva: el contador vive en el Durable
Object y sobrevive a la limpieza diaria. `VOZ_MINUTOS_DIA` (10 min, dos
llamadas de 5 min) frena un pico. Cada llamada en vuelo reserva
`VOZ_SEGUNDOS_MAX` (300 s, el máximo de una llamada). Cuando se agota cualquiera de los dos, `/api/voz/estado`
dice `sin_presupuesto` y la web enseña el vídeo o el chat de texto. Si se
recarga Vapi, basta con subir `VOZ_MINUTOS_TOTAL` y desplegar.

El estado (cuotas, tickets, llamadas, topes por conversación) vive en un único
Durable Object con SQLite (`src/guardian.js`), el único tipo que permite
Workers Free. La memoria de un Worker no sirve: cada instancia tiene la suya.

## Probar en local

Sin cuentas ni red: Postgres + PostgREST locales imitan Supabase, y un
Turnstile falso sustituye al de Cloudflare.

```bash
cd worker && npm install
POSTGREST=/ruta/a/postgrest bash test/base-local.sh   # base con schema.sql + seed-demo.sql
cp .dev.vars.example .dev.vars                        # y pega la clave que imprime el script
node test/turnstile-falso.mjs &                       # :8788
node test/supabase-falso.mjs &                        # :54322 → PostgREST :54321
npm run dev                                           # wrangler dev en :8787
npm run test:local                                    # 77 comprobaciones
```

El panel contra el Worker local: en `app/`, `VITE_DEV_API=http://127.0.0.1:8787 npm run dev`
(o compila con `npm run build -- --mode demo` usando `app/.env.demo.example`).

Lo que **no** se puede probar en local: la llamada real de Vapi (colgar por
`controlUrl` y la reescritura del prompt fallan por red, y lo registran), el
Turnstile real y el simulador sin `ANTHROPIC_API_KEY`.

## Despliegue y primera llamada (orden vigente, 2026-12-19)

Ninguna clave se escribe en un chat ni en el repo. Las que elige una persona se
pegan en el panel de Cloudflare; las aleatorias se generan y se pasan por
tubería a `wrangler secret put`, sin mostrarse nunca en pantalla.

1. **Primer despliegue sin claves** (en `worker/`): `npm install`,
   `npx wrangler login`, `npm run deploy`. Apuntar la URL
   (`https://cira-demo.<cuenta>.workers.dev`), ponerla en `WORKER_URL` de
   `wrangler.toml` y volver a desplegar. `…/health` responde con todo en `false`.
2. **Clave de Supabase, desde el panel**: en Supabase, proyecto *cira* →
   *Project Settings* (rueda dentada) → *API Keys* → bloque *Secret keys* →
   *Add new secret key* con nombre `cira-worker` → copiar el valor
   `sb_secret_…` con el botón de copiar. En Cloudflare: *Workers & Pages* →
   `cira-demo` → *Settings* → *Variables and Secrets* → *Add* → tipo
   **Secret**, nombre `SUPABASE_SERVICE_KEY`, pegar el valor → *Deploy*.
   Igual con `SUPABASE_URL` = `https://tzcvjpzqkeipysgajida.supabase.co`
   (no es secreta, pero va junto a la clave). Un `wrangler deploy` posterior no
   borra los secretos guardados así.
3. **Comprobar**: `…/health?comprobar=1` debe decir `"supabase": true` y
   `"supabaseResponde": "ok"` (lee el restaurante Bomakafe de verdad; nunca
   devuelve valores).
4. **Secretos aleatorios** (en `worker/`, no se ven):
   ```bash
   openssl rand -base64 48 | npx wrangler secret put DEMO_JWT_SECRET
   umask 077; openssl rand -hex 32 > ../.cira-webhook-secret
   npx wrangler secret put VAPI_WEBHOOK_SECRET < ../.cira-webhook-secret
   ```
   `.cira-webhook-secret` está en `.gitignore`; se borra tras conectar Vapi.
5. **Vapi y Turnstile, desde el panel de Cloudflare** (como en el paso 2):
   `VAPI_PRIVATE_KEY` (Vapi → *Org Settings → API Keys*, la privada),
   `VAPI_ORG_ID` (Vapi → *Org Settings*) y `TURNSTILE_SECRET_KEY` (Cloudflare
   → *Turnstile → Add widget*, modo *Managed*, hostname `localhost` para la
   primera prueba; la *site key* es pública y va al panel).
   `…/health` debe quedar con todo en `true` salvo `simulador`.
6. **Conectar Cira en Vapi** (desde la raíz del repo; `.env` está ignorado):
   pegar `VAPI_PRIVATE_KEY=…` en `.env` con un editor y lanzar
   ```bash
   CIRA_ASSISTANT_ID=455daeca-8188-408c-8875-c5481b044094 \
   CIRA_WORKER_URL=https://cira-demo.<cuenta>.workers.dev \
   CIRA_VAPI_SECRET="$(cat .cira-webhook-secret)" \
   node scripts/cira-vapi.mjs actualizar --si
   ```
   Al terminar relee el asistente (`verificar`) y debe marcar ✔ en 300 s,
   20 s de silencio, grabación `false`, Server URL y herramientas del Worker
   con secreto. Si algo sale ✖, no se llama. Después: `rm .cira-webhook-secret`.
7. **Primera llamada corta**: en `app/`, crear `.env.local` con
   `VITE_DEMO=1`, `VITE_API_BASE=<WORKER_URL>` y
   `VITE_TURNSTILE_SITE_KEY=<site key>`; `npm install && npm run dev` y abrir
   `http://localhost:5173` (está en `ALLOWED_ORIGINS`). Llamada de menos de un
   minuto; después `node scripts/cira-vapi.mjs latencia <callId>`.
   Desde el botón «Talk» del panel de Vapi la llamada **se corta sola**: no
   lleva ticket y el Worker la cuelga por diseño.
8. Al publicar en Firebase: quitar `localhost` de `TURNSTILE_HOSTNAMES`, de
   `ALLOWED_ORIGINS` y del widget, y añadir los dominios de la web.

## Pasos del dueño para el sábado (referencia original)


Orden pensado para no bloquearse. Ninguna clave se pega en el chat ni en el repo:
van con `wrangler secret put` o en los paneles de cada servicio.

1. **Cloudflare** (gratis): crear la cuenta si no existe. En `worker/`:
   `npm install` y `npx wrangler login`.
2. **Supabase de demo** (gratis, proyecto propio de la demo):
   el proyecto ya existe y tiene cargados `supabase/schema.sql` y
   `supabase/seed-demo.sql` (restaurante ficticio Bomakafe; se cargaron el
   2026-12-18). Si hubiera que rehacerlo, se ejecutan esos dos ficheros en
   *SQL Editor*, en ese orden. Apuntar la
   *Project URL* y la *secret key* (`sb_secret_…`, en *Settings → API Keys*).
3. **Turnstile**: en el panel de Cloudflare, *Turnstile → Add widget*, modo
   *Managed*, hostnames: el dominio de Firebase (`<proyecto>.web.app` y
   `<proyecto>.firebaseapp.com`) y el definitivo cuando exista. Apuntar la
   *site key* (pública, para el panel) y la *secret key*.
4. **Anthropic** (simulador de texto): crear una clave solo para la demo y
   poner un límite de gasto de 1 $/mes en la consola.
5. **Vapi**: con el asistente Cira creado (fase 6), apuntar el *Org ID*, la
   clave **privada** y el id del asistente. Recargar crédito prepagado y
   **desactivar la recarga automática**.
6. **Secretos del Worker** (en `worker/`, uno por uno; cada comando pide el valor):
   ```bash
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_KEY
   npx wrangler secret put DEMO_JWT_SECRET        # openssl rand -base64 48
   npx wrangler secret put TURNSTILE_SECRET_KEY
   npx wrangler secret put VAPI_PRIVATE_KEY
   npx wrangler secret put VAPI_ORG_ID
   npx wrangler secret put VAPI_WEBHOOK_SECRET    # openssl rand -base64 32; el mismo en el asistente
   npx wrangler secret put ANTHROPIC_API_KEY
   ```
7. **Variables** en `worker/wrangler.toml`: en `ALLOWED_ORIGINS`, los orígenes
   de la web (`https://<proyecto>.web.app,https://<proyecto>.firebaseapp.com`);
   `TURNSTILE_HOSTNAMES` con esos hostnames sin `https://`. `VAPI_ASSISTANT_ID`
   ya apunta a Cira (`455daeca-8188-408c-8875-c5481b044094`).
8. **Desplegar**: `npm run deploy`. Copiar la URL que da
   (`https://cira-demo.<cuenta>.workers.dev`) en `WORKER_URL` y desplegar otra
   vez. Comprobar `https://…workers.dev/health`: todo en `true`.
9. **Asistente Cira**: su *Server URL* es `<WORKER_URL>/vapi/eventos` y sus
   herramientas `<WORKER_URL>/vapi/tools`, ambas con el `VAPI_WEBHOOK_SECRET`.
   Se conectan con `WORKER_URL=… VAPI_WEBHOOK_SECRET=… node scripts/cira-vapi.mjs actualizar --si`
   (fase 6). En la clave **pública** de Vapi, limitar los orígenes a los de la
   web y el asistente a `455daeca-8188-408c-8875-c5481b044094` (el Worker ya
   firma sus JWT con esas mismas restricciones).
10. **Panel**: en `app/`, copiar `.env.demo.example` a `.env.demo` con la URL
    del Worker y la site key de Turnstile; `npm install && npm run build -- --mode demo`.
    Copiar `app/dist/` a `public/cira/` del repo de la web y añadir a su
    `firebase.json` (dentro de `hosting`):
    ```json
    "rewrites": [{ "source": "/cira/**", "destination": "/cira/index.html" }],
    "headers": [{
      "source": "/cira/**",
      "headers": [
        { "key": "Permissions-Policy", "value": "microphone=(self)" },
        { "key": "Content-Security-Policy", "value": "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://cira-demo.<cuenta>.workers.dev https://api.vapi.ai https://*.daily.co wss://*.daily.co; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:" }
      ]
    }]
    ```
    Los dominios de Vapi y Daily se confirman con la primera llamada real
    (fase 7): si la consola del navegador marca un bloqueo de CSP, se añade ese
    dominio. Después, `firebase deploy`.
11. **Comprobar**: abrir `https://<proyecto>.web.app/cira`, «Entrar como
    demo», ver el plano de Bomakafe y crear una reserva.

Coste fijo de todo lo anterior: 0 $. Gasto variable: crédito de Vapi (sin
recarga) + límite de Anthropic.
