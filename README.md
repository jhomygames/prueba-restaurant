# Agente de restaurante por voz y WhatsApp

> Proyecto personal de Jhomar Delgado (PMP Studio HQ). Agente conversacional que atiende llamadas y mensajes de WhatsApp de un restaurante: toma reservas, responde preguntas sobre la carta y los horarios, y deriva a una persona cuando hace falta.

<!-- TODO: captura o GIF del panel / de una conversación de reserva -->
<!-- ![Panel de reservas](docs/captura-panel.png) -->

**Demo:** _pendiente de enlace público — ver «Estado del proyecto»._

## El problema que resuelve

Un restaurante pequeño pierde reservas cuando el teléfono suena en hora punta y nadie puede atenderlo, y pierde tiempo respondiendo siempre las mismas preguntas (horario, carta, alérgenos, si hay mesa para ocho). Este agente atiende esos dos canales —llamada y WhatsApp— con la información real del local, guarda la reserva en la misma agenda que usa el equipo y solo pasa la conversación a una persona cuando el caso lo requiere.

## Qué hace

- **Reservas por voz:** el cliente llama, el agente (Vapi) pregunta fecha, hora y comensales, comprueba disponibilidad y confirma la reserva.
- **Reservas y preguntas por WhatsApp:** el mismo backend atiende mensajes vía Twilio WhatsApp Business API, con Claude (Anthropic) en un bucle de *tool-use* que consulta carta, horarios y disponibilidad antes de responder.
- **Agenda con reglas reales de sala:** capacidad por mesa, unión de mesas cuando un grupo no cabe en una sola, tramos ocupados por cada mesa y rechazo explícito si el hueco supera la capacidad (nunca guardar en silencio una reserva imposible).
- **Panel de gestión:** aplicación web (carpeta `app/`) para ver y editar reservas, mesas y configuración del local, con sesiones firmadas (JWT).
- **Multi-restaurante:** un registro central con cada local y sus credenciales propias de Twilio/Vapi guardadas cifradas desde el panel; si un local no pone las suyas, se usan unas credenciales centrales de *fallback* (útil en sandbox).
- **Derivación a humano:** transferencia al número de staff por WhatsApp cuando el agente no puede resolver el caso.
- **Simulador de llamadas:** herramienta interna para probar el comportamiento del agente sin hacer llamadas reales.

## Stack

| Capa | Tecnología |
|---|---|
| Backend | Node.js ≥ 20, Express 4 (`src/server.js`, rutas en `src/routes/`, lógica en `src/services/`) |
| Voz | Vapi (assistant + webhooks + tools contra este backend) |
| WhatsApp | Twilio WhatsApp Business API |
| IA | Claude (Anthropic SDK) con *tool-use* para WhatsApp y el simulador |
| Datos | Supabase (base principal de reservas); Airtable como registro histórico / esquema documentado en `AIRTABLE_SCHEMA.md` |
| Panel | Vite + TypeScript (`app/`) |
| Seguridad | JWT para sesiones del panel, bcrypt para contraseñas, cifrado de secretos por restaurante, secreto compartido para endpoints internos |

## Cómo correrlo en local

Requisitos: Node.js ≥ 20 (ver `.nvmrc`) y cuentas/claves de Anthropic, Twilio, Vapi y Supabase (ver variables abajo).

```bash
git clone https://github.com/jhomygames/prueba-restaurant.git
cd prueba-restaurant
npm install
cp .env.example .env   # rellena tus claves; el .env nunca se sube a GitHub
npm run dev            # backend con recarga automática (node --watch)
# o, sin recarga:
npm start
```

El servidor escucha en el puerto de `PORT` (3000 por defecto). El panel web vive en `app/`:

```bash
cd app
npm install
npm run dev
```

> Para que Vapi y Twilio puedan llamar a este backend necesitas una URL pública (`PUBLIC_BASE_URL`): en local, un túnel (p. ej. ngrok); en despliegue, la URL del servicio (Railway/Render).

## Variables de entorno

Plantilla completa y comentada en [`.env.example`](.env.example). Sin valores, son estas:

| Variable | Para qué |
|---|---|
| `PORT` | Puerto del servidor |
| `INTERNAL_JOBS_SECRET` | Secreto compartido que protege los endpoints `/internal/*` |
| `ANTHROPIC_API_KEY` | Claude: bucle de tool-use de WhatsApp y simulador de llamadas |
| `REGISTRO_BASE_ID` | Base central del registro multi-restaurante |
| `AUTH_JWT_SECRET` | Firma de las sesiones del panel (JWT) |
| `TENANT_SECRETS_KEY` | Cifrado de las credenciales que cada restaurante guarda desde el panel |
| `AIRTABLE_API_KEY`, `AIRTABLE_WORKSPACE_ID` | Airtable (registro / alta de locales) |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` | Credenciales centrales de Twilio WhatsApp (fallback) |
| `STAFF_WHATSAPP_NUMBER` | Número de staff para la derivación a humano |
| `VAPI_PRIVATE_API_KEY`, `VAPI_WEBHOOK_SECRET` | Vapi (voz) |
| `PUBLIC_BASE_URL` | URL pública del backend, para tools de Vapi y webhook de WhatsApp |
| `GOOGLE_REVIEW_URL` | Enlace de reseña de Google por defecto |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Base de datos principal (clave de servicio; nunca la pública) |

## Estado del proyecto

Proyecto personal, en desarrollo activo. Funciona en local y ha sido probado con conversaciones y reservas de prueba; **no está desplegado para un cliente ni atiende un restaurante real en producción**. La siguiente fase es publicar una demo con datos ficticios para poder probarlo desde el navegador.

Documentación interna del repo: `CLAUDE.md` (estado y decisiones), `AIRTABLE_SCHEMA.md`, `IDENTIFICAR_RESTAURANTE.md` y los planes `PLAN_AGENDA_Y_HORARIOS.md` / `PLAN_SUPABASE_PRINCIPAL.md`.

## Autor

Jhomar Delgado — operaciones e IA conversacional, fundador de PMP Studio HQ.
