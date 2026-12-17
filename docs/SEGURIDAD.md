# Seguridad · Fase 1 del plan (higiene antes de publicar)

*17-12-2026. Rama `claude/project-thread-ozdk32`. El Rincón Venezolano sigue en
producción hasta el sí expreso del dueño para la fase 2, así que todo lo de aquí
está pensado para no cortar el servicio.*

## 1. Secretos en el historial de git

**Resultado: ninguna credencial real en ningún commit.** Se escanearon las 104
confirmaciones de todas las ramas (`main`, `dev/integraciones-terceros`) con
**gitleaks 8.24.3** y, además, con búsquedas propias de los formatos que usa este
proyecto: claves de Anthropic (`sk-ant-`), JWT (la `service_role` antigua de
Supabase), claves nuevas de Supabase (`sb_secret_`, `sbp_`), Twilio (`AC…`, `SK…`),
tokens de Airtable (`pat…`), GitHub, Stripe/webhooks, Google y claves privadas. Ningún
`.env` real se ha llegado a confirmar nunca.

Lo que gitleaks marcó son **identificadores, no credenciales**: ids de asistentes y
números de Vapi, el id del espacio de trabajo de Airtable y la referencia del
proyecto de Supabase. No dan acceso por sí solos, pero dicen dónde atacar, así que se
han quitado del árbol actual (ver §3). Siguen en commits antiguos: por eso el plan
es publicar un **repo nuevo con un único commit limpio**, sin reescribir este.

Para repetir el escaneo:

```bash
gitleaks git --log-opts="--all" .   # historial completo
gitleaks dir .                      # árbol actual (debe dar «no leaks found»)
```

`.gitleaks.toml` ignora los marcadores de la documentación (`patXXXX…`, `<ref-…>`).

## 2. Dependencias

| Paquete | Antes | Después |
|---|---|---|
| Servidor (raíz) | 6 vulnerabilidades: 1 crítica (`proxy-addr`), 3 altas (`body-parser`, `axios`, `follow-redirects`), 2 moderadas (`qs`, `semver`) | **0** (`npm audit fix` + `npm update express twilio qs`, sin cambiar versiones mayores ni `package.json`) |
| Panel (`app/`) | 0 | **0**. Ojo: `app/package-lock.json` está en `.gitignore`, así que Railway instala versiones nuevas en cada build. Conviene versionarlo en la fase 3 para que los builds sean repetibles. |

## 3. Datos reales retirados del árbol

| Qué | Dónde estaba | Ahora |
|---|---|---|
| Teléfono real de un cliente | comentarios de `phone.js`, `customerMemory.js`, `connectors/n8n.js`, `import-n8n-csv.js`, `AIRTABLE_SCHEMA.md`, `REGISTRO_DE_CAMBIOS.md` | `+34600111222` (ficticio) |
| Teléfono del restaurante | `IDENTIFICAR_RESTAURANTE.md`, `VOLVER_ATRAS_VAPI.md`, `REGISTRO_DE_CAMBIOS.md` | `+34910000000` (ficticio) |
| Correo personal del administrador | `scripts/setup-registro.js` | variable `ADMIN_EMAIL` |
| Correo de acceso del dueño | por defecto en 3 pruebas de API | obligatorio `TEST_EMAIL` |
| Ids de Vapi (asistentes, número) | `CLAUDE.md`, `VOLVER_ATRAS_VAPI.md`, `IDENTIFICAR_RESTAURANTE.md`, `setup-registro.js` | marcadores `<assistant-id-…>` o variables |
| Ids de Airtable (espacio, bases) | `CLAUDE.md`, `REGISTRO_DE_CAMBIOS.md`, `setup-registro.js`, `provision-restaurant.js` | marcadores o variables |
| Referencia del proyecto de Supabase | `PLAN_*.md`, `connectors/supabase.js` | `<ref-proyecto-supabase>` |
| Rutas locales con el usuario de Windows | `PLAN_AGENDA_Y_HORARIOS.md`, `TUTORIAL_NUEVO_RESTAURANTE.md` | `<carpeta-del-proyecto>` |
| Teléfonos de clientes inventados del simulador | `CallSimulator.tsx` | rango `+34 600 000 1xx`, que no corresponde a nadie |

**Se queda a propósito mientras el Rincón esté en producción** (son datos del
negocio, no personales, y los usan los scripts de operación): el slug
`el-sazon-venezolano` como valor por defecto de los scripts y `datos/carta-rincon-venezolano.json`.
**No deben pasar al repo público**: el repo nuevo parte del restaurante ficticio.
El `REGISTRO_DE_CAMBIOS.md` y `CLAUDE.md` tampoco deberían publicarse tal cual: cuentan
la historia de un cliente real.

## 4. Cambios de código que permiten rotar sin cortes

- **Claves nuevas de Supabase.** `supabaseClient.js`, `connectors/supabase.js` y los
  scripts `vapi-*.js` aceptan una clave secreta nueva (`sb_secret_…`) en
  `SUPABASE_SERVICE_KEY`. Supabase pide mandarlas solo en la cabecera `apikey`, no como
  `Bearer`, porque no son JWT; la `service_role` antigua sigue funcionando igual.
- **Secretos con periodo de gracia.** `VAPI_WEBHOOK_SECRET_PREVIO` e
  `INTERNAL_JOBS_SECRET_PREVIO`: mientras existan, el servidor acepta también el secreto
  anterior. Así se cambia el servidor primero y luego Vapi y n8n, sin ventana de
  llamadas rechazadas.
- `/internal/*` compara el secreto en tiempo constante (`safeCompare`), como ya hacía
  `/vapi/tools`.

## 5. Claves que hay que rotar (lo hace el dueño, en sus paneles)

**Antes de empezar: fusionar este PR a `main` y esperar a que Railway lo despliegue.**
Sin él, una clave `sb_secret_…` rompería la base de datos. Regla para cada clave:
**crear la nueva → ponerla en todos los consumidores → comprobar → revocar la vieja.**
Nunca revocar primero. La comprobación mínima tras cada paso: `GET /health` responde
`ok`, se puede entrar al panel y una llamada de prueba a Marta consulta disponibilidad.

### 1 · Supabase `service_role` (la más crítica: salta toda la seguridad de filas)

Motivo: está **en claro dentro de nodos de n8n** y probablemente pegada en chats.

1. Supabase → proyecto del Rincón → **Settings → API Keys → Secret keys → Create**.
   Crear **dos**: `railway` y `n8n`, para poder revocar una sin tocar la otra.
2. **Railway** → servicio → Variables → `SUPABASE_SERVICE_KEY` = la clave `railway`.
   Redeploy y comprobar.
3. **n8n** → flujos activos **WF07, WF05b y WF06b**: sustituir el valor en claro por una
   *Credential* de n8n (tipo Header Auth, cabecera `apikey`) con la clave `n8n`, y
   **quitar la cabecera `Authorization: Bearer`** de esos nodos HTTP. Ejecutar cada flujo
   una vez a mano. Si algún nodo usa el nodo nativo «Supabase» de n8n, comprobar que
   acepta la clave nueva; si no, dejarlo con la antigua hasta el apagado.
4. `.env` local del dueño (para los scripts `vapi-*.js`).
5. Supabase → **Logs** → confirmar durante un día que ya nada usa la clave antigua.
6. Supabase → API Keys → **Legacy API keys → Disable**. Esto desactiva también la `anon`
   antigua: el panel no la usa (habla con el backend), pero hay que confirmar que n8n
   tampoco. Después, **JWT Keys → rotar/revocar el secreto JWT antiguo** (la app no usa
   Supabase Auth, tiene su propio login).

### 2 · `ANTHROPIC_API_KEY`

1. console.anthropic.com → **API Keys → Create key** (`cira-railway`), con límite de
   gasto mensual en el workspace.
2. Railway → `ANTHROPIC_API_KEY`. Redeploy. Probar el simulador de llamada del panel.
3. Revisar si **n8n** (WhatsApp) o **Vapi → Provider Keys** usan una clave de Anthropic
   propia; si es la misma, cambiarla allí también (una clave por consumidor).
4. Borrar la clave antigua en la consola.

### 3 · Vapi `VAPI_PRIVATE_API_KEY`

1. dashboard.vapi.ai → **Organization → API Keys → Create private key**.
2. Railway → `VAPI_PRIVATE_API_KEY`. Redeploy.
3. Panel de Cira → **Configuración → Vapi** del Rincón: pegar la clave nueva (va cifrada
   en `restaurantes.vapi_api_key_enc`; los scripts `vapi-*.js` la leen de ahí).
4. `.env` local. Si n8n llama a la API de Vapi, cambiarla allí.
5. Comprobar con `node scripts/vapi-ver-tools.js <assistantId>` y borrar la antigua.

### 4 · `VAPI_WEBHOOK_SECRET` (secreto entre Vapi/n8n y `/vapi/tools`)

Primero comprobar en `GET /health` si `vapiToolsProtegido` es `true`. Si es `false`,
**cualquiera con el id del asistente puede crear y anular reservas**: ponerlo es más
urgente que rotarlo.

1. Generar uno: `openssl rand -hex 32`.
2. Railway: `VAPI_WEBHOOK_SECRET_PREVIO` = el actual (si había) y `VAPI_WEBHOOK_SECRET` =
   el nuevo. Redeploy.
3. Vapi: `node scripts/vapi-poner-secreto.js <assistantId> --secreto=<nuevo> --aplicar`.
4. n8n: actualizar la cabecera `x-vapi-secret` en los flujos que llamen a `/vapi/tools`.
5. Llamada de prueba. Borrar `VAPI_WEBHOOK_SECRET_PREVIO` y redeploy.

### 5 · `INTERNAL_JOBS_SECRET`

Igual que el anterior con `INTERNAL_JOBS_SECRET_PREVIO`. Consumidores: los escenarios
de Make (desactivados) y cualquier flujo de n8n que llame a `/internal/*`.

### 6 · `AUTH_JWT_SECRET`

`openssl rand -hex 32` → Railway → redeploy. Efecto: todo el personal tiene que volver
a iniciar sesión. Hacerlo en horario sin servicio.

### 7 · Retirar en vez de rotar

- **Token de Airtable** (`AIRTABLE_API_KEY`): Airtable está retirado. Revocarlo en
  airtable.com/create/tokens tras confirmar que ningún flujo de n8n usa Airtable. Lo
  que aún lo lee en el servidor (simulador, recordatorios, sondeo) ya no funciona.
- **Twilio** (`TWILIO_AUTH_TOKEN`): sale del proyecto en la fase 2. Si se ha pegado en
  algún chat, rotarlo ya (Console → Account → API keys & tokens → token secundario →
  promover); si no, se da de baja con la cuenta.
- **Make**: la conexión de API que se usó para crear los escenarios, si sigue activa.

### No rotar sin preparación: `TENANT_SECRETS_KEY`

Cifra las credenciales de cada local guardadas en Supabase. Cambiarla deja esas
credenciales ilegibles. No hay indicio de fuga; si hiciera falta, primero hay que
descifrar con la vieja y volver a cifrar con la nueva.

## 6. Pendiente después de esta fase

- `/vapi/tools` sigue aceptando todo si falta `VAPI_WEBHOOK_SECRET` (fail-open, a
  propósito para no tumbar a Marta). En el backend de demo debe ser obligatorio.
- Respuestas de error que devuelven `err.message` al cliente, sin cabeceras de
  seguridad, rate-limit del login en memoria: van en la fase 3/5.
- RLS en `whatsapp_chat_historial` (aplazado; desaparece con el apagado).
