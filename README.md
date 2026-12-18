# Cira · recepcionista de voz con IA para restaurantes

> Proyecto personal de Jhomar Delgado (PMP Studio HQ). Cira atiende a los clientes de un restaurante por voz y por chat: toma, cambia y anula reservas, responde sobre la carta, los alérgenos y los horarios, y pasa a una persona cuando hace falta. La reserva aparece al momento en el plano del panel del equipo.

![Plano de mesas del panel de Cira](docs/capturas/fase4/light-03-plano.png)

**Demo:** _enlace pendiente_ · **Vídeo (60-90 s):** _enlace pendiente_ · **Caso de estudio:** [docs/CASO-DE-ESTUDIO.md](docs/CASO-DE-ESTUDIO.md)

La demo funciona sobre **Casa Olmo**, un restaurante **ficticio**: carta, alérgenos, horarios, clientes y reservas inventados, que se reinician cada noche. Puedes llamar a Cira desde el navegador o escribirle, y ver la reserva aparecer en el plano.

## El problema que resuelve

Un restaurante pequeño pierde reservas cuando el teléfono suena en hora punta y nadie puede atenderlo, y pierde tiempo respondiendo siempre las mismas preguntas (horario, carta, alérgenos, si hay mesa para ocho). Cira atiende esas conversaciones con la información real del local, guarda la reserva en la misma agenda que usa el equipo y solo pasa la conversación a una persona cuando el caso lo requiere.

Nació como piloto en un restaurante real (julio-noviembre de 2026). Lo que salió bien, lo que falló en llamadas reales y cómo se convirtió en esta demo está en el [caso de estudio](docs/CASO-DE-ESTUDIO.md).

## Qué hace

- **Llamada de voz desde el navegador** (Vapi Web SDK): fecha, hora y comensales, disponibilidad real, alergias, confirmación y código de reserva. Antes de abrir el micrófono, un aviso de privacidad y una casilla de consentimiento.
- **Chat de texto** con la misma Cira y el mismo código de herramientas: el visitante hace de cliente.
- **Agenda con reglas reales de sala**: tramos ocupados por mesa, silla extra cuando un grupo desborda por poco, unión de mesas desde el panel, horario por turnos, grupos de 10 o más derivados a una persona.
- **Carta con los 14 alérgenos** editable desde el panel; Cira nunca afirma que un plato es apto si el dato no lo dice.
- **Avisos simulados**: confirmaciones, cambios, anulaciones y avisos al encargado van a una bandeja en lugar de enviarse por WhatsApp o SMS.
- **Panel del equipo** (`app/`): plano, agenda, carta, clientes y configuración, en modo claro y oscuro.

<p>
  <img src="docs/capturas/fase7/aviso-llamada.png" alt="Aviso de privacidad antes de la llamada" width="49%" />
  <img src="docs/capturas/fase7/chat-texto.png" alt="Chat de texto con Cira" width="49%" />
</p>

## Arquitectura de la demo

```
Navegador (web del autor, ruta /cira)
   ├─ Panel de Cira (estático) ─────────────── Firebase Hosting
   ├─ Turnstile (anti-bots) ────────────────── Cloudflare
   ├─ API del panel, tokens de voz, ────────── Cloudflare Workers Free ──► Supabase Free (solo demo)
   │  herramientas, cuotas, reinicio nocturno
   ├─ Llamada de voz ──► Vapi (Cira · Claude Haiku 5.5) ──► herramientas en el Worker
   └─ Chat de texto ───► Claude Haiku 5.5 vía Worker
```

| Pieza | Dónde vive en el repo |
|---|---|
| Motor de reservas (disponibilidad, alta, cambio, anulación, reglas de sala) | `src/services/agente.js`, `src/services/repo/` |
| Agente Cira: guion, herramientas, validación, topes, configuración de Vapi | `agente-cira/` |
| Backend de la demo (Cloudflare Worker) | `worker/` |
| Panel | `app/` |
| Esquema y datos ficticios | `supabase/` |
| Servidor Express para desarrollo local | `src/server.js` |
| Paquete para la web en Firebase | `escaparate/` |

## Seguridad y coste

La demo es pública, así que está pensada para que nadie pueda gastar de más ni manipular a Cira:

- **Tope de gasto en el proveedor**: crédito prepagado de Vapi sin recarga automática (≈ 10 $/mes en total). Al agotarse, la página enseña el vídeo grabado.
- **Cuotas en el servidor**: 3 llamadas al día por IP, 2 a la vez, minutos repartidos por días; límites de turnos de texto por hora y por día.
- **Voz atada al servidor**: JWT de Vapi de 2 minutos, válido solo para Cira y ese origen, sin overrides; ticket de un solo uso, y sin ticket el Worker cuelga.
- **«El modelo propone, el servidor decide»**: cada argumento de herramienta se valida (fechas, grupo, longitud de notas) y hay topes por conversación.
- **Prompt injection**: batería de 29 ataques repetibles en `scripts/test-inyeccion/` (sin red, con el modelo real o contra la demo desplegada).
- **CORS con lista cerrada**, token en `Authorization` (sin cookies), Turnstile en cada acción que gasta, CSP estricta en `/cira`.
- **Datos**: RLS activada en todas las tablas y solo la clave de servicio accede; el restaurante sale siempre de la sesión, nunca del cuerpo de la petición.

Coste fijo: **0 $** (Firebase Hosting, Workers y Supabase en sus planes gratuitos).

## Stack

| Capa | Tecnología |
|---|---|
| Backend de la demo | Cloudflare Workers + Durable Object con SQLite (cuotas y tickets) |
| Backend local | Node.js ≥ 20, Express 4 |
| Datos | Supabase (PostgreSQL), esquema versionado en `supabase/schema.sql` |
| Voz | Vapi (Deepgram para transcribir, ElevenLabs para la voz, Daily para el audio) |
| IA | Claude Haiku 5.5 (Anthropic) |
| Panel | React 19 + Vite + Tailwind 4 |

## Cómo correrlo en local

Requisitos: Node.js ≥ 20 y una base PostgreSQL con API REST de Supabase (un proyecto de Supabase **solo de demo**, o PostgreSQL + PostgREST en local, ver `supabase/README.md`).

```bash
npm install
cp .env.example .env          # SUPABASE_URL, SUPABASE_SERVICE_KEY, AUTH_JWT_SECRET, ANTHROPIC_API_KEY

# Base de datos: esquema + restaurante ficticio
psql "$DATABASE_URL" -f supabase/schema.sql
psql "$DATABASE_URL" -f supabase/seed-demo.sql      # define y ejecuta demo_reiniciar()

npm run build                 # compila el panel en app/dist
npm start                     # http://localhost:3000  ·  demo@cira.example / cira-demo
```

Para el backend de la demo (Worker) en local, con Postgres + PostgREST y un Turnstile falso: [`worker/README.md`](worker/README.md).

### Pruebas

```bash
npm test                                   # sin red: fechas habladas
node scripts/test-cira.mjs                 # sin red: validación, conocimiento, Vapi, latencia
node scripts/test-inyeccion/run.mjs        # sin red: batería de prompt injection (modo servidor)
cd app && npx tsc --noEmit                 # tipos del panel

# Con base (restaurante `pruebas`, supabase/seed-pruebas.sql)
npm run test:db
PORT=3111 npm start &                      # y TEST_EMAIL / TEST_PASSWORD del restaurante `pruebas`
npm run test:api
```

La integración continua (`.github/workflows/ci.yml`) pasa las pruebas sin red, compila el panel y comprueba que el Worker empaqueta.

## Variables de entorno

Plantilla comentada en [`.env.example`](.env.example) (servidor local), [`app/.env.demo.example`](app/.env.demo.example) (panel de la demo) y `worker/.dev.vars.example` (Worker).

| Variable | Para qué |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Base de datos (clave de servicio; nunca la pública) |
| `AUTH_JWT_SECRET` | Firma de las sesiones del panel |
| `ANTHROPIC_API_KEY`, `CIRA_MODEL` | Chat de texto con Cira |
| `VAPI_WEBHOOK_SECRET`, `VAPI_PRIVATE_API_KEY` | Voz: secreto de las herramientas y gestión del asistente |
| `TENANT_SECRETS_KEY` | Cifrado de la clave de Vapi guardada desde el panel |
| `PUBLIC_BASE_URL` | URL pública del backend, para las herramientas de Vapi |

## Documentación

- [`docs/CASO-DE-ESTUDIO.md`](docs/CASO-DE-ESTUDIO.md): del piloto real a la demo pública.
- [`docs/CIRA-AGENTE.md`](docs/CIRA-AGENTE.md): diseño del agente, latencia y defensa contra inyección.
- [`docs/PLAN.md`](docs/PLAN.md): plan por fases.
- [`docs/SEGURIDAD.md`](docs/SEGURIDAD.md): higiene y rotación de claves.
- [`escaparate/README.md`](escaparate/README.md): cómo se publica dentro de una web en Firebase Hosting.
- [`REGISTRO_DE_CAMBIOS.md`](REGISTRO_DE_CAMBIOS.md): historial sesión a sesión.

## Autor

Jhomar Delgado — operaciones e IA conversacional, fundador de PMP Studio HQ.
