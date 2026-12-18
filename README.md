# Cira · recepcionista de voz con IA para restaurantes

> Proyecto personal de Jhomar Delgado (PMP Studio HQ). Cira atiende a los clientes de un restaurante por voz y por chat: toma, cambia y anula reservas, responde sobre la carta, los alérgenos y los horarios, y pasa a una persona cuando hace falta. La reserva aparece al momento en el plano del panel del equipo.

<!-- TODO (fase 7): captura o GIF del panel / de una conversación de reserva -->

**Demo:** _pendiente de enlace público (fase 7 de `docs/PLAN.md`)._ La demo funciona sobre **Casa Olmo**, un restaurante **ficticio**: carta, alérgenos, horarios, clientes y reservas inventados.

## El problema que resuelve

Un restaurante pequeño pierde reservas cuando el teléfono suena en hora punta y nadie puede atenderlo, y pierde tiempo respondiendo siempre las mismas preguntas (horario, carta, alérgenos, si hay mesa para ocho). Cira atiende esas conversaciones con la información real del local, guarda la reserva en la misma agenda que usa el equipo y solo pasa la conversación a una persona cuando el caso lo requiere.

## Qué hace

- **Reservas por voz** (Vapi): fecha, hora y comensales, disponibilidad real, alergias, confirmación en voz alta y código de reserva.
- **Simulador de texto** en el panel: la misma Cira (Claude) y el mismo código de herramientas que la voz, sin llamar por teléfono.
- **Agenda con reglas reales de sala**: tramos ocupados por mesa, silla extra cuando un grupo desborda por poco, unión de mesas desde el panel, horario por turnos, grupos de 10 o más derivados a una persona.
- **Carta con los 14 alérgenos** editable desde el panel; el agente nunca afirma que un plato es apto si el dato no lo dice.
- **Avisos simulados**: confirmaciones, cambios, anulaciones y avisos al encargado se guardan en una bandeja (`mensajes_simulados`) en lugar de enviarse por WhatsApp o SMS.
- **Panel de gestión** (`app/`): plano, agenda, carta, clientes y configuración, con sesiones firmadas (JWT).

## Stack

| Capa | Tecnología |
|---|---|
| Backend | Node.js ≥ 20, Express 4 (`src/server.js`, rutas en `src/routes/`, lógica en `src/services/`). El backend de la demo pública pasa a Cloudflare Workers (fase 5) |
| Datos | Supabase (PostgreSQL). Esquema versionado en `supabase/schema.sql` |
| Voz | Vapi (asistente «Cira» con herramientas contra `/vapi/tools`) |
| IA | Claude (Anthropic SDK), Claude Haiku 5.5 por defecto |
| Panel | React 19 + Vite + Tailwind (`app/`) |
| Seguridad | JWT, bcrypt, RLS sin políticas en todas las tablas, secreto compartido en las herramientas de voz |

## Cómo correrlo en local

Requisitos: Node.js ≥ 20 y una base PostgreSQL con API REST de Supabase (un proyecto de Supabase **solo de demo**, o PostgreSQL + PostgREST en local).

```bash
npm install
cp .env.example .env          # SUPABASE_URL, SUPABASE_SERVICE_KEY, AUTH_JWT_SECRET, ANTHROPIC_API_KEY

# Base de datos: esquema + restaurante ficticio
psql "$DATABASE_URL" -f supabase/schema.sql
psql "$DATABASE_URL" -f supabase/seed-demo.sql      # define y ejecuta demo_reiniciar()

npm run build                 # compila el panel en app/dist
npm start                     # http://localhost:3000  ·  demo@cira.example / cira-demo
```

`demo_reiniciar()` borra y vuelve a sembrar Casa Olmo con fechas relativas a hoy; el backend de demo la llama cada noche.

### Pruebas

```bash
npm test                      # sin red
# Con base: cargar también supabase/seed-pruebas.sql (restaurante `pruebas`)
npm run test:db
PORT=3111 npm start &         # y TEST_EMAIL=pruebas@cira.example TEST_PASSWORD=cira-demo
npm run test:api
```

Las pruebas escriben con fecha 2099 en el restaurante `pruebas` y se limpian solas.

## Variables de entorno

Plantilla comentada en [`.env.example`](.env.example).

| Variable | Para qué |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Base de datos (clave de servicio; nunca la pública) |
| `AUTH_JWT_SECRET` | Firma de las sesiones del panel |
| `ANTHROPIC_API_KEY`, `CIRA_MODEL`, `CIRA_CUSTOMER_MODEL` | Simulador de llamada |
| `VAPI_WEBHOOK_SECRET`, `VAPI_PRIVATE_API_KEY` | Voz: secreto de las herramientas y gestión del asistente |
| `TENANT_SECRETS_KEY` | Cifrado de la clave de Vapi guardada desde el panel |
| `PUBLIC_BASE_URL` | URL pública del backend, para las herramientas de Vapi |

## Estado del proyecto

Demo de portafolio en construcción, por fases (`docs/PLAN.md`). La versión anterior atendió un restaurante real en pruebas; esa instalación se está dando de baja y la demo no usa ninguno de sus datos.

Documentación del repo: `docs/PLAN.md` (plan vigente), `CLAUDE.md` (estado y reglas para quien trabaje en el código), `REGISTRO_DE_CAMBIOS.md` (historial).

## Autor

Jhomar Delgado — operaciones e IA conversacional, fundador de PMP Studio HQ.
