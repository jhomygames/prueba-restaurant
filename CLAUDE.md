# CLAUDE.md — Cira

Cira es una recepcionista de voz con IA para restaurantes. Hoy es una **demo de
portafolio** sobre un restaurante **ficticio**, «Bomakafe» (slug `bomakafe`): nada
de este repo debe leer ni escribir datos de un restaurante real.

- **Plan vigente**: `docs/PLAN.md` (fases 0-7). Manda sobre cualquier otro documento.
- **Historial**: `REGISTRO_DE_CAMBIOS.md`. Al terminar cada sesión de trabajo se añade
  un bloque nuevo con `/registroupd` (ver `.claude/commands/registroupd.md`).
- Documentos antiguos (Airtable, n8n, el agente «Marta» del Rincón Venezolano, planes
  de 2026-08) están en `docs/historico/` y en el historial de git. Son contexto, no
  instrucciones.

## Estado (actualizado 2026-12-18, fase 3 del plan)

- **Base de datos: Supabase**, una sola base para todos los locales con la columna
  `restaurante` (slug) en cada tabla. Esquema versionado en `supabase/schema.sql`
  (idempotente; RLS activada y sin políticas en todo: solo la clave de servicio accede).
- **Datos de demo**: `supabase/seed-demo.sql` define `public.demo_reiniciar()`
  (security definer, solo `service_role`), que borra y siembra Bomakafe con fechas
  relativas a hoy. Usuario del panel: `demo@cira.example` / `cira-demo`.
- **Avisos simulados**: confirmaciones, cambios, anulaciones y avisos al encargado se
  escriben en `mensajes_simulados` (`src/services/avisos.js`). No hay Twilio, n8n,
  WhatsApp real, recordatorios reales, Make ni Airtable: se retiraron en la fase 3.
- **Voz**: Vapi llama a `POST /vapi/tools`. `src/services/dialectoMarta.js` traduce el
  vocabulario del antiguo agente «Marta»; se borra cuando se confirme el apagado del
  Rincón (fase 2). El asistente «Cira» y su guion definitivo son la fase 6
  (`agente-cira/`).
- **Chat de texto** (`POST /api/sim/turno`, mismo contrato en `src/routes/callSim.js` y
  en el Worker): el visitante hace de cliente y Cira responde con el guion de
  `agente-cira/` (conocimiento del local desde la base, herramientas reducidas y
  `validar()`, traducidas a `agente.js` con `traducirParaAgente`), igual que la voz, con
  Claude Haiku 5.5 (`CIRA_MODEL`). El panel lo llama con
  `api.simTurno` (`CallSimulator.tsx`). La llamada web es `LlamadaWeb.tsx` (solo con
  `VITE_DEMO=1`): aviso de privacidad y consentimiento antes de Turnstile y micrófono.
- **Escaparate** (fase 7): `escaparate/` empaqueta el panel para `/cira` de la web del
  dueño en Firebase; `scripts/crear-repo-publico.sh` prepara el repo público con un
  único commit (no publica). Rutas que no se publican: `scripts/repo-publico.excluir`.
- **Backend de la demo pública**: Cloudflare Worker (fase 5). Importa directamente
  `agente.js`, `repo/*`, `horario.js`, `fechaHablada.js`, `allergens.js`, `phone.js`,
  `avisos.js` y `supabaseClient.js`: **no renombrarlos** y no meterles dependencias de
  Node (`fs`, `crypto`, SDKs) sin hablarlo.

## Estructura

```
src/
  server.js                 Express: sirve /api, /vapi/tools y el panel (app/dist)
  routes/
    auth.js                 login JWT, requireAuth (el tenant sale SIEMPRE del token)
    staffApi.js             CRUD del panel: mesas, plantas, decoraciones, reservas, carta, clientes
    settingsApi.js          datos del local, horario (turnos) y agente de Vapi
    callSim.js              chat de texto con Cira, /api/sim/turno (agente-cira + agente.js)
    vapiTools.js            herramientas de la voz
  services/
    supabaseClient.js       acceso a datos; el restaurante es obligatorio en cada consulta
    repo/restaurantes.js    directorio de locales y usuarios
    repo/reservas.js        lectura (formas comunes para panel y agente)
    repo/escribir.js        disponibilidad, alta, cambio y anulación de reservas
    agente.js               herramientas del agente (fechas habladas, horario, grupos)
    avisos.js               avisos simulados -> mensajes_simulados
    horario.js, fechaHablada.js, allergens.js, phone.js, secretBox.js, vapiAdmin.js
    dialectoMarta.js        traductor del agente antiguo (a retirar)
  config/
    tools.js                esquema de herramientas (simulador y vapiAdmin)
    voicePrompt.js          guion provisional de Cira
supabase/
  schema.sql                esquema completo
  seed-demo.sql             Bomakafe + demo_reiniciar()
  seed-pruebas.sql          restaurante `pruebas` para los tests
app/                        panel (React 19 + Vite + Tailwind)
scripts/                    pruebas (test-*.js), alta de locales y utilidades de Vapi
docs/                       PLAN.md, SEGURIDAD.md, historico/
```

## Reglas que hay que mantener

- El tenant nunca sale del body ni de la query: en `/api/*` sale del JWT; en la voz,
  del assistantId o del número llamado.
- `supabaseClient` lanza si una consulta a una tabla con datos de un local no lleva
  restaurante. Solo `restaurantes` y `usuarios` están exentas, por motivo.
- Una reserva imposible no se guarda en silencio: fuera de horario, sin mesa, mesa
  ocupada o capacidad insuficiente devuelven un motivo explícito.
- Alérgenos: nunca afirmar que un plato es apto si el dato no lo dice; la nota original
  del cliente no se sustituye nunca.
- Nunca commitear `.env`; solo `.env.example`. Nada de datos personales reales en el
  repo (va a ser público).
- Cambios en el esquema: editar `supabase/schema.sql` de forma idempotente y probar a
  cargarlo dos veces sobre una base con datos.

## Pruebas

`npm test` (sin red). Con base: `npm run test:db`; con el servidor en `PORT=3111` y
`TEST_EMAIL`/`TEST_PASSWORD` del restaurante `pruebas`: `npm run test:api`. Escriben con
fecha 2099 en `pruebas` y se limpian solas. Se pueden correr sin Supabase con
PostgreSQL + PostgREST locales (ver `REGISTRO_DE_CAMBIOS.md`, sesión 2026-12-18).
