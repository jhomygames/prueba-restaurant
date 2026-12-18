# Registro de cambios

Historial de todo lo construido, sesión por sesión. La sesión más reciente va
arriba.

**Cómo mantenerlo**: al terminar cada sesión de trabajo se añade un bloque nuevo
al principio, con la fecha, qué se hizo, qué se verificó y qué quedó pendiente.
Los fallos encontrados se anotan aunque se hayan corregido en el momento — el
valor del registro está en poder mirar atrás y entender por qué algo es como es.


---

## Sesión 2026-12-18 · Escaparate de portafolio (fase 7, sin desplegar ni publicar)

Objetivo: dejar lista la parte de la fase 7 que no necesita accesos del dueño, sobre
las fases 3-6 todavía en PR. Rama `claude/project-thread-v9z7er`, que integra #5, #4,
#3 y #6.

### Integración de las fases 3-6

Conflictos resueltos: `SettingsView.tsx` (se queda el recorte de la fase 3, sin las
tarjetas de WhatsApp ni de plataformas, con el estilo de la fase 4), `app/metadata.json`
(borrado, fase 3), `.gitignore` y este registro (se suman). `LoginView.tsx` se mezcló
solo. `DemoAcceso` pasa a usar el `Aviso` de la marca.

### Llamada web y chat de texto

- `LlamadaWeb.tsx`: comprueba `/api/voz/estado` (si no hay minutos, vídeo de
  `VITE_VIDEO_URL` y paso al chat); aviso de privacidad y casilla **antes** de cargar
  Turnstile o el SDK de Vapi y de pedir el micrófono; JWT + ticket del Worker; cuenta
  atrás con `segundosMax`, transcripción, silenciar y colgar. El SDK de Vapi va en un
  trozo aparte (344 kB) que solo se descarga al llamar.
- `CallSimulator.tsx` reescrito: el visitante escribe como cliente y Cira responde con
  `api.simTurno`. Se retira el cliente simulado por Claude (doblaba el coste y el
  visitante solo miraba). Express sustituye `/api/call/*` por `/api/sim/turno` con el
  contrato del Worker, para que el panel tenga un solo camino.
- Turnstile compartido en `app/src/lib/turnstile.ts`. Claves de `localStorage` del panel
  con prefijo `cira:` (pedido por el plan).

### Escaparate, documentación y CI

- `escaparate/`: `empaquetar.sh` (build `/cira/`, busca secretos, mide peso: ~1 MB),
  `generar-firebase.mjs` (rewrite + CSP con hash del script en línea +
  `Permissions-Policy: microphone=(self)`) y procedimiento con la lista de orígenes en
  tres sitios (Worker, Vapi, Turnstile).
- README de portafolio, `docs/CASO-DE-ESTUDIO.md` (piloto sin nombre del restaurante ni
  datos de clientes) y `docs/VIDEO-GUION.md` (75 s, 7 escenas).
- `.github/workflows/ci.yml`: pruebas sin red, tipos y build del panel, dry-run del
  Worker y gitleaks sobre los ficheros (el historial tiene identificadores antiguos que
  gitleaks marca). `app/package-lock.json` pasa a versionarse.
- `scripts/crear-repo-publico.sh`: repo local de un solo commit, con lista de rutas
  excluidas, lista de patrones vetados, gitleaks y enlaces del README. No publica.

### Verificado

- `tsc --noEmit` y `vite build` del panel (modo demo, base `/cira/`).
- Chat y llamada con API simulada en Playwright, claro y oscuro: conversación con
  herramientas, aviso, casilla y error de Turnstile con icono y texto (Turnstile real
  bloqueado por la red del entorno). Capturas en `docs/capturas/fase7/`.
- `npm test`, `scripts/test-cira.mjs` (11 grupos) y la batería de inyección en modo
  servidor (17/17); `wrangler deploy --dry-run` del Worker.
- `empaquetar.sh` con un `.env.demo` de prueba y `crear-repo-publico.sh` hasta el commit
  único (135 ficheros, sin coincidencias vetadas, gitleaks limpio).

### Pendiente

Del dueño: acceso a la web de Firebase (o copiar el paquete y desplegar), dominio,
llamada real (fija los dominios de la CSP y la latencia), grabar el vídeo, decidir
licencia, nombre del repo y publicarlo. Sin probar: llamada real con el SDK de Vapi.

---

## Sesión 2026-12-18 · Backend de demo en Cloudflare Workers (fase 5, sin desplegar)

Objetivo: preparar el backend de la demo pública en Cloudflare Workers Free contra
un Supabase Free solo de demo, listo para que el dueño lo despliegue el sábado.
No se ha creado ninguna cuenta ni desplegado nada.

### Qué se construyó (carpeta `worker/`)

- **Un Worker sin Express** que reutiliza los módulos de `src/services`
  (reservas, horario, fechas habladas, `agente.js`) y los de `agente-cira/`
  (validación, topes, prompt). Se descartó correr Express dentro del Worker: el
  router propio es pequeño, no depende de compatibilidades de middleware y la
  API del panel mantiene exactamente las rutas y formas de `staffApi.js`.
- **CORS con lista cerrada** (`ALLOWED_ORIGINS`): sin origen de la lista no hay
  API, ni siquiera para scripts sin `Origin`. Nunca `*`, nunca cookies.
- **«Entrar como demo»**: Turnstile → sesión firmada por el Worker (2 h) en la
  cabecera Authorization. El login con contraseña responde 410 en la demo.
- **Voz con ticket de un solo uso**: el Worker firma un JWT público de Vapi de 2
  minutos limitado al origen y al asistente Cira, con `allowTransientAssistant:
  false` (el navegador no puede cambiar prompt, voz ni duración), más un ticket
  que el navegador pasa en `variableValues`. El ticket se gasta cuando Vapi
  avisa de que la llamada empieza; si falta, caduca o se reutiliza, se cuelga
  por la `controlUrl`. Las herramientas solo atienden llamadas con ticket.
- **Cuotas y presupuesto** en un Durable Object con SQLite (el único tipo de
  Workers Free): sesiones por IP, 3 llamadas/día por IP, 2 simultáneas, minutos
  del mes repartidos por días, turnos del simulador por IP y diarios, escrituras
  del panel por sesión y los topes por conversación de `agente-cira/limites.js`.
  La memoria del Worker no sirve para esto: cada instancia tiene la suya.
- **Anti-inyección en el servidor**: el conocimiento del local nunca llega por
  `variableValues` (lo controla el navegador). El Worker reescribe el prompt del
  asistente en Vapi tras el reinicio nocturno y 30 s después de la última
  edición de carta, horario o información del local.
- **Simulador de texto** `POST /api/sim/turno` con Claude Haiku 5.5 y el mismo
  ejecutor validado que la voz; el navegador solo manda texto, nunca resultados
  de herramientas.
- **Reinicio nocturno** con Cron Trigger: `demo_reiniciar()` de la fase 3.
- **Panel**: `vite.config.ts` con base configurable (`/cira/`), `api.ts` con
  `VITE_API_BASE`, token en `cira:token` y `DemoAcceso.tsx` (botón con Turnstile).

### Fallos encontrados por el camino

- El primer intento de crear un plato devolvía 500: el esquema exige los 14
  alérgenos con su grafía exacta. Ahora el Worker normaliza («sesamo» →
  «Sésamo») y rechaza con 400 lo que no sea de los 14; cualquier otro CHECK de
  la base se traduce a 400/409 en vez de 500.
- `info_local` usa `pregunta`/`respuesta`, no título/contenido como se supuso al
  principio; corregido contra el esquema real.
- Con los 70 minutos reales, el reparto diario deja una sola llamada en vuelo:
  las pruebas de concurrencia suben el presupuesto en `.dev.vars`.

### Verificado

`worker/test/local.mjs` contra `wrangler dev` con PostgreSQL 16 + PostgREST
12.2.3 locales cargados con `supabase/schema.sql` y `seed-demo.sql`, y un
Turnstile falso: 77/77 comprobaciones (CORS, sesión, API del panel, solapes,
recortes de entrada, JWT de Vapi y su firma, ticket consumido/reutilizado/
ausente, herramientas con topes, grupo grande a la bandeja, cuotas y cron).
El panel compila con `--mode demo` bajo `/cira/`. **No verificado**: llamada
real de Vapi, colgado por `controlUrl`, PATCH del asistente, Turnstile real y
simulador con Claude (no hay red hacia esos servicios desde aquí).

### Estado

Rama `claude/project-thread-lwa87b`, apilada sobre las fases 3 y 6. Sin
desplegar: los pasos del dueño están en `worker/README.md`.

---

## Sesión 2026-12-18 · Agente Cira en Vapi (fase 6, sin crear el asistente)

Objetivo: dejar el agente de voz de la demo versionado en el repo, listo para que el dueño lo
cree en su cuenta de Vapi. Rama `claude/project-thread-2o056i`. Detalle en `docs/CIRA-AGENTE.md`.

### Qué se construyó

- `agente-cira/` (ESM sin dependencias, lo importan el Worker y Node): guion único de Cira,
  conocimiento de Casa Olmo desde la base (`carta`, `turnos`, `info_local`) saneado y marcado
  como datos, 6 herramientas estrechas + `endCall`, validación en el servidor, topes por
  llamada, configuración del asistente (Claude Haiku 5.5, 3 perfiles de fin de turno, 3 min de
  máximo, 20 s de silencio, sin grabación) y análisis de latencia por turno.
- `scripts/cira-vapi.mjs`: `plan` (sin red), `crear --si`, `actualizar --si`, `latencia <callId>`.
- `scripts/test-inyeccion/`: 29 ataques repetibles en tres modos (servidor, modelo, worker).

### Decisiones

- **El conocimiento no viaja en `variableValues`** (las controla el navegador y el JWT de Vapi
  las deja pasar): el Worker reescribe el prompt del asistente con `cuerpoActualizacion()`.
- **Consultar, cambiar y anular solo con el código**: en llamada web no hay teléfono, y buscar
  por nombre leía reservas ajenas. Sin memoria de clientes.
- Topes por llamada: 25 herramientas, 2 reservas, 3 cambios, 3 anulaciones.

### Verificado

- `node scripts/test-cira.mjs`: 11 grupos de pruebas, todos bien.
- `node scripts/test-inyeccion/run.mjs` (modo servidor): 17/17.
- Modos `modelo` y `worker` **sin ejecutar**: no hay clave de Anthropic en este entorno y el
  Worker aún no está desplegado. Tampoco se ha hecho la llamada real: requiere la cuenta del dueño.

---

## Sesión 2026-12-18 · Recorte del código y restaurante ficticio (fase 3 del plan Cira)

Objetivo: dejar un solo camino de datos (Supabase), versionar el esquema, crear el
restaurante ficticio de la demo y quitar todo lo que la demo no usa. Las fases 4
(identidad), 5 (Worker) y 6 (agente Cira) trabajan en paralelo en sus ramas; los
nombres de ficheros, tablas y columnas se acordaron con ellas antes de escribir.

### Esquema y semilla

- `supabase/schema.sql`: no existía ningún SQL en el repo. Se **reconstruyó a partir de
  lo que el código lee y escribe**, no de un volcado de producción (no se tocó esa base).
  Idempotente, RLS activada sin políticas en las 12 tablas. Nuevas: `info_local`
  (preguntas frecuentes del local, para la fase 6) y `mensajes_simulados` (bandeja de
  avisos, contrato de la fase 5). `historial_reservas` gana `restaurante`.
  `whatsapp_chat_historial` (de n8n) no entra.
- `supabase/seed-demo.sql`: **Casa Olmo**, cocina de mercado en Madrid, todo inventado.
  15 mesas en sala, barra y terraza; 33 platos con recetas inventadas y alérgenos
  asignados según esas recetas, cubriendo los 14; un plato no disponible para probar que
  el agente lo respeta; 19 entradas de información práctica; clientes y reservas de
  relleno. Va dentro de `demo_reiniciar()` porque el Worker la llama cada noche.
- `supabase/seed-pruebas.sql`: restaurante `pruebas` con horario amplio para los tests.
  Antes las pruebas escribían en la base real del Rincón con fecha 2099 y dependían de
  su horario; ahora no tocan ni la demo.

### Retirado

Capa de Airtable entera, `autoSync`, conectores de plataformas (TheFork, n8n, demo),
recordatorios y reseñas reales (`internalJobs`), el WhatsApp antiguo, scripts de
Airtable, blueprints de Make, la carta del Rincón, `src/config/menu.json`, los restos de
Google AI Studio en `app/` y la dependencia `twilio`. En Configuración desaparecen las
tarjetas de WhatsApp (Twilio) y de plataformas externas. Los documentos antiguos pasan a
`docs/historico/`; CLAUDE.md queda solo con el estado vigente.

`notificaciones.js` (llamaba a webhooks de n8n) y `transferToHuman.js` (Twilio) se
sustituyen por `avisos.js`, que escribe en `mensajes_simulados`. Así `agente.js` ya no
arrastra nada que no funcione en un Worker. Los avisos se esperan con `await` (nunca
lanzan): en un Worker una promesa suelta puede cortarse al responder.

Se mantiene `dialectoMarta.js` mientras el asistente Marta pueda seguir recibiendo
llamadas: su apagado depende de pasos del dueño en Vapi.

### Simulador

`callSim.js` usaba `toolDispatcher` (Airtable): sus reservas nunca aparecían en el panel.
Ahora ejecuta `agente.js`, el mismo código que la voz, con Claude Haiku 5.5
(`CIRA_MODEL`). El guion provisional (`voicePrompt.js`) pasa a llamarse Cira, solo en
español, con la zona horaria del local, el umbral real de grupos (10) y la herramienta
de modificar. El guion definitivo es de la fase 6.

### Fallos encontrados al probar (corregidos)

- `restaurantes.duracion_reserva_min` **no se leía nunca**: `aRestaurante` no lo
  mapeaba, así que lo guardado en Configuración no llegaba al cálculo de solapes, que
  usaba siempre 120 minutos.
- El esquema de herramientas llama al consentimiento `lopd_accepted`, pero `agente.js`
  solo leía `lopd`: toda reserva hecha con ese esquema quedaba sin consentimiento y sin
  aviso de confirmación. Ahora acepta los dos.
- `historial_reservas` se escribía sin restaurante (estaba en la lista de tablas sin
  tenant por herencia de n8n).
- `PATCH /api/reservations/:id` con la misma mesa como principal y unida dejaba la
  reserva «Mesa 7 + Mesa 7». Lo destapó `test-fusion-mesas`; ahora responde 409
  `misma_mesa`.
- Primera versión de la semilla: una reserva de cena caía en domingo, que no tiene cena.
  Se separaron los días con comida de los días con cena.

### Verificado

- `schema.sql` y `seed-demo.sql` cargados **dos veces** en PostgreSQL 16 local sin
  errores; todas las reservas de la semilla caen dentro de un turno; un rol sin permisos
  recibe `permission denied` al llamar a `demo_reiniciar()`.
- Con PostgREST 13 delante de esa base (y un proxy que imita `/rest/v1` de Supabase),
  `agente.js` de punta a punta: disponibilidad, crear, modificar y anular por fecha
  hablada, grupo de 12 derivado, lunes cerrado, carta sin gluten, plato no disponible
  oculto y avisos escritos en la bandeja.
- `test-solapes`, `test-silla-extra`, `test-dialecto-marta`, `test-fecha-hablada`, y con
  el servidor en marcha `test-fusion-mesas`, `test-patch-reserva` y `test-turnos-api`:
  todos en verde. `tsc --noEmit` y `vite build` del panel; `npm audit`: 0.
- **No verificado**: una conversación real del simulador con Claude (no había clave de
  Anthropic en el entorno) ni nada contra Supabase de verdad.

### Estado

Rama `claude/project-thread-m1xfuu`, en PR para revisión del dueño. Pendiente: crear el
proyecto Supabase de demo y cargar el esquema y la semilla (necesita al dueño), borrar
`dialectoMarta.js` tras el apagado de Marta, y que la fase 6 sustituya el guion
provisional.


---

## Sesión 2026-12-18 · Identidad Cira y rediseño del plano (fase 4 del plan)

Rama `claude/project-thread-0csbob`. Solo lo visual del panel (`app/`); backend sin tocar.

- **Tokens nuevos** en `app/src/index.css`: crema por defecto, azul noche en oscuro. Primario =
  terracota oscurecida `#9B5039` (5,3:1; la pura da 4,46), reservada = dorado oscurecido
  `#8A5F24` (ya no coincide con el primario), ocupada = terracota, éxito `#237A57`, error
  `#A63A2E`, con variantes claras en oscuro (todas ≥4,5:1 medidas con la fórmula WCAG).
- **Tipografía**: Saira Extra Condensed 500 en titulares y cifras grandes, Saira en el cuerpo,
  Saira Semi Condensed con números tabulares donde antes había JetBrains Mono.
- **Marca**: «DineControl AI» → Cira en login, cabecera, plano, título y metadata. Símbolo
  y favicon PROVISIONALES dibujados según la descripción (`CiraMarca.tsx`, `public/`): se
  sustituyen por el SVG oficial cuando llegue.
- **Plano rediseñado**: el estado va en el tablero y se distingue sin color (libre claro,
  reservada tintada con contorno grueso, ocupada maciza, fuera de servicio rayada y
  discontinua); sillas con respaldo curvo y siempre neutras; muros rayados como en un plano;
  macetas vistas desde arriba; sofá con cojines; barra con canto dorado; avisos debajo de la
  mesa; selección con anillo en vez de cambio de color; leyenda con la misma muestra.
- **Errores con icono y texto** (componente `Aviso`), incluida la pérdida de conexión, que
  antes era solo un punto rojo.
- **Arreglos de paso**: una mesa fuera de servicio volvía a «libre» por un efecto de `App.tsx`;
  una mesa con el grupo sentado se pintaba como reservada.
- **Arnés de capturas** `app/scripts/capturas.mjs`: Vite + API simulada con un restaurante
  ficticio, fotos de todas las vistas en claro, oscuro y móvil, sin backend.

### Verificado

`tsc --noEmit` y `vite build` del panel; capturas de todas las vistas en los dos temas y en
móvil (algunas en `docs/capturas/fase4/`).

### Pendiente

SVG oficial del símbolo; revisión del dueño; el tema se guarda ahora en `cira:theme`
(quien tenía el oscuro elegido vuelve a ver el claro una vez).

---

## Sesión 2026-12-17 · Higiene de seguridad (fase 1 del plan Cira)

Primera fase del plan acordado para convertir Cira en demo de portafolio. Detalle y
lista de rotación de claves en `docs/SEGURIDAD.md`.

- **Historial de git escaneado** (104 commits, todas las ramas) con gitleaks 8.24.3 y
  patrones propios: ninguna credencial real. Solo identificadores (ids de Vapi y Airtable,
  referencia de Supabase), quitados del árbol; siguen en commits viejos, de ahí el repo
  público nuevo y limpio.
- **Dependencias**: servidor de 6 vulnerabilidades (1 crítica, 3 altas) a 0 sin cambiar
  versiones mayores; panel en 0.
- **Datos reales fuera**: teléfono de cliente, teléfono del local, correos, rutas locales e
  ids sustituidos por ficticios, marcadores o variables de entorno.
- **Rotación sin cortes**: el servidor acepta claves nuevas de Supabase (`sb_secret_…`, solo
  en `apikey`) y secretos `*_PREVIO` durante el cambio; `/internal/*` compara en tiempo
  constante.

### Verificado

`tsc --noEmit` y `vite build` del panel; arranque del servidor y `/health`; pruebas sin red
`thefork-parser` y `fecha-hablada` en verde; cabeceras de Supabase con clave antigua y nueva;
`/internal/*` y `/vapi/tools` aceptan el secreto previo solo con su variable puesta.

### Pendiente

Rotar las claves (las rota el dueño en sus paneles, en el orden de `docs/SEGURIDAD.md`, tras
desplegar este cambio).

---

## Sesión 2026-11-05 · Despliegue de unir mesas y verificación en local

- **Subido a `origin/main`** (`c2d36f8..474c211`): unir mesas (`211c59d`), modal que espera
  al servidor (`5e24848`) y la documentación (`474c211`). Railway no se pudo comprobar: el
  plan está sin renovar, así que el despliegue queda pendiente de que se renueve.
- **Verificado en local** (puerto 3111, base real de Supabase): lint y build limpios; suites
  `dialecto-marta`, `fecha-hablada`, `silla-extra`, `solapes` y `thefork-parser` en verde.
  Reserva de prueba de 9 personas el 2099-01-07: el panel ofreció fusionar, guardó
  `mesa_id=2` + `mesa_id_secundaria=6`, el modal se cerró al confirmar el servidor, y la
  reserva (id 257) se anuló al terminar.
- **Producción**: la columna `reservas.mesa_id_secundaria` existe. «Victor» y «Ocupado» ya
  estaban en `cancelled`; no se borraron.
- **Pendiente**: `fusion-mesas`, `patch-reserva` y `turnos-api` (piden `TEST_PASSWORD`);
  `patch-reserva` además cerró con un error interno de Node en Windows; el rechazo con el
  modal abierto no se probó; renovar Railway y verificar allí.

---

## Sesión 2026-09-03 (continuación) · Unir mesas

El restaurante probó anoche crear 2 reservas ficticias para un grupo de 9,
esperando que el sistema uniera dos mesas, y no ocurrió nada especial. Se
investigó qué pasó de verdad: **ninguna de las dos reservas era de 9
personas** (una de 4, otra de 8) — no era el caso de la silla extra fallando,
era que elegir una mesa a mano desde el panel se saltaba TODA la validación de
capacidad, silenciosamente. Se reprodujo en producción: 9 personas en Mesa 6
(8 plazas) elegida a mano se guardaba tal cual, sin aviso, sin nota, sin
rechazo. Ese era el fallo real.

Se pidió entonces la función de unir mesas: cuando el grupo no cabe ni con la
silla extra, un desplegable para elegir con qué otra mesa se fusiona.

### La columna nueva

`reservas.mesa_id_secundaria` (bigint, nullable). `NULL` = reserva normal.

### El motor (`escribir.js`)

`tramosOcupados()` ahora emite un tramo por CADA mesa que ocupa una reserva —
antes solo miraba `mesa_id`, así que la mesa secundaria de una fusión se veía
libre para cualquiera que la consultase por su lado.

`crearReserva()` y `modificarReserva()`, con mesa señalada a mano:
- si viene `mesaIdSecundaria`: comprueba que las DOS estén libres, y si alguna
  no lo está dice cuál (`mesa_secundaria_ocupada`)
- si NO viene: aplica el mismo margen de "una silla más" que ya usaba el
  reparto automático — y si el hueco es mayor, **rechaza** con
  `capacidad_insuficiente` en vez de guardarlo en silencio. Esto es lo que
  cierra el fallo reportado.

La voz nunca puede fusionar (no hay forma de "elegir de un desplegable" por
teléfono): `modificarReserva` solo activa esta lógica en el camino de mesa
señalada a mano, que Marta nunca usa — sigue escalando grupos de 10+ a un
humano exactamente igual que antes.

### El panel (`ReservationModal.tsx`)

Al superar la capacidad de la mesa aparece un desplegable con las demás mesas
de la planta, filtradas a las libres a esa hora y fecha (mismo criterio de
solape que el servidor), cada una con su capacidad conjunta. Elegir una
actualiza al momento la insignia de la cabecera ("Mesa 6 + Mesa 4") y el
aviso. Sin elegir ninguna, con hueco de 1 persona se avisa que se añadirá una
silla; con más, se avisa que no se podrá guardar sin fusionar.

**Un fallo propio, encontrado probando y corregido antes de terminar**: abrir
una reserva fusionada haciendo clic en su mesa SECUNDARIA (en vez de la
principal) mostraba "Mesa 4 + Mesa 4" en vez de "Mesa 6 + Mesa 4" — y guardar
desde ahí habría reasignado la mesa principal a la secundaria, robándole la
mesa a la reserva sin que nadie lo pidiera. La causa: el componente confundía
"la mesa que se pulsó para abrir el modal" con "la mesa principal de verdad".
Se introdujo `mesaPrincipal`, derivada de la reserva real y no del clic, y se
usa en capacidad, desplegable y guardado.

Otros lugares que antes solo miraban `r.tableId === X` (el plano, la agenda
del día, `pasesDeMesa` en `turnos.ts`) se actualizaron con un `ocupaMesa()`
compartido para que la mesa fusionada también se vea reservada.

### Verificación (local, sin desplegar)

`scripts/test-fusion-mesas.js` (nuevo, 14 comprobaciones): el bug original
reproducido y confirmado corregido, el caso de unir dos mesas de principio a
fin, la mesa secundaria quedando ocupada para terceros, rechazo si la
secundaria elegida ya está cogida, PATCH añadiendo y quitando una fusión, y
que un grupo de 9 con silla extra sigue exactamente igual que antes. Más las
44 comprobaciones de las cuatro suites anteriores, todas en verde.

En el navegador: el desplegable aparece con las mesas libres y su capacidad
conjunta, la insignia y el aviso se actualizan en vivo, se guarda con las dos
mesas correctas en la base, el plano marca AMBAS mesas como reservadas, la
Agenda del Día dice "Mesa 6 + Mesa 4", clicar la mesa secundaria abre la misma
reserva con la mesa principal correcta (tras el arreglo), y el servidor
rechaza con mensaje claro si se intenta guardar sin fusionar cuando no cabe.

**Detalle preexistente encontrado, sin tocar**: el modal cierra siempre tras
pulsar guardar, incluso si el servidor rechaza la reserva — el error solo se
ve en el aviso emergente, con el formulario ya cerrado. No es nuevo de esta
sesión (afecta a cualquier rechazo, no solo a capacidad); se deja anotado, no
se corrige sin que se pida.

**Sin desplegar todavía.** No se tocaron las 2 reservas ficticias del
restaurante ("Victor", "Ocupado") que quedaban de las pruebas de anoche.

### El detalle que quedó anotado, ahora también arreglado

El modal cerraba siempre al pulsar guardar, sin esperar la respuesta del
servidor — si rechazaba la reserva, el aviso llegaba con el formulario ya
cerrado, sin dónde corregir nada. Afectaba a los tres sitios que guardan (el
botón principal, "Guardar y Sentar" y "Ocupar Mesa Ya").

`App.tsx` ya no traga el error: lo relanza después de registrarlo en el
historial de notificaciones, para que quien de verdad decide qué hacer con el
fallo (el modal) lo reciba. `ReservationModal.tsx` espera esa respuesta antes
de cerrar; si falla, el motivo real del servidor queda escrito junto al pie
del formulario, con todos los datos que se habían rellenado intactos. Los tres
botones se deshabilitan mientras se guarda, para no poder mandar la misma
reserva dos veces de un doble clic.

Verificado en el navegador forzando un rechazo real (mismo teléfono de
relleno en dos reservas del mismo turno → "Ese cliente ya tiene una reserva
ese mismo turno."): el modal se quedó abierto, el aviso apareció donde debía,
y no quedó ninguna fila huérfana en la base.


---

## Sesión 2026-09-03 · Modo claro

Se pidió un modo claro además del oscuro actual, en tonos hueso cálido — nunca
blanco puro. Se planeó primero con una paleta de muestra (artefacto interactivo
con las dos versiones lado a lado) antes de tocar código, y se aprobó tal cual.

### El sistema ya estaba listo para esto

Auditar `index.css` mostró que las 14 variables `--color-brand-*` cubren toda
la app — ningún componente tiene un color de superficie o texto suelto fuera de
ese sistema, salvo lo que debe ignorar el tema a propósito (el mockup de
WhatsApp del simulador de mensajes, las insignias rojas de alerta, el fondo
oscurecido de los modales). Un modo claro se resolvía redefiniendo esas mismas
variables, sin tocar componentes uno a uno.

**Colores nuevos** (`index.css`, bloque `html[data-theme="light"]`): rampa de
seis superficies en hueso cálido, de `#EAE1D2` (suelo del plano) a `#FFFFFB`
(máxima elevación) — el tono más claro sigue siendo un 99.6% blanco, nunca
puro. El ámbar de marca (`#f59e0b`) y el rojo (`#ef4444`) se oscurecen a
`#B45309` y `#B91C1C`: no es estético, es necesario — el ámbar se usa como
color de TEXTO en más de 90 sitios de la app (iconos activos, pestañas,
insignias) y sobre hueso claro el original cae a ~2:1 de contraste,
ilegible. Los nuevos pasan el mínimo de accesibilidad AA (~4.8:1 y ~8.3:1).

**De paso**, dos clases que el código ya usaba pero nunca se definieron
(`brand-primary-hover` en el botón de subir foto de un plato,
`brand-text-dim` en tres sitios de Configuración) quedaron definidas — antes
no hacían nada.

### El interruptor

`index.html`: script bloqueante en `<head>`, antes de cualquier otra cosa, que
lee `localStorage` y pone `data-theme="light"` en `<html>` si corresponde —
sin esto habría un parpadeo oscuro→claro en cada carga para quien eligiera
claro. Se quitó también `class="dark"` de `<html>`, vestigio sin uso (ningún
componente usa el `dark:` de Tailwind).

`App.tsx`: el estado del tema vive en el componente `App` de nivel superior, NO
dentro de `Panel` — `Panel` se remonta con `key={session.restaurant.slug}` si
se cambia de restaurante, y el tema es una preferencia del navegador, no del
local; meterlo dentro de `Panel` lo habría reiniciado en cada remontaje.

`SettingsView.tsx`: tarjeta "Apariencia" al final, junto a Cuenta — dos botones
Sol/Luna con el mismo patrón segmentado que ya usa el selector de turno
COMIDA/CENA/TODO. Por defecto sigue en oscuro; la elección se guarda en
`localStorage` sin distinguir restaurante (es del navegador).

### Un fallo de herramienta, no de código

Probando en viewport móvil emulado, un botón salió gris oscuro cuando debía
ser hueso casi blanco. La variable CSS real (`--color-brand-surface-high:
#fffdf7`, comprobado leyendo la propiedad computada) estaba correcta — era
Chrome, bajo emulación de Android, repintando la página con su heurística de
"oscuro automático" para contenido sin `color-scheme` declarado. Se añadió
`color-scheme: dark` / `light` junto a cada bloque de tokens, que le dice a
cualquier navegador "esta página ya gestiona su propio tema, no lo adivines" —
cierra esto para cualquier usuario real con esa opción del sistema activada,
no solo para el emulador de pruebas.

### Verificación (local, sin desplegar)

Typecheck y build limpios. En el navegador, con sesión y datos reales: las
ocho vistas (Plano, Agenda del Día, modal de reserva con el calendario
vertical y sus alergias, Carta con 109 platos, Clientes, Calendario, Login,
Configuración) revisadas en claro y sin un solo elemento ilegible. El
interruptor confirmado en ambos sentidos (`data-theme` + `localStorage`
correctos tras cada cambio), sin parpadeo al recargar con claro ya guardado, y
el oscuro exactamente igual que antes de este cambio — ni un hex tocado. Sin
errores en consola. Datos de prueba borrados.


---

## Sesión 2026-09-03 · Agenda del día en la barra lateral del plano

Se pidió un espacio bajo "Estado de Ocupación" con la lista de reservas del día:
mesa, nombre, hora y personas, en modo lista y visualmente cuidado.

**`AgendaDelDia.tsx`** (nuevo): tarjeta que enseña las reservas vivas del día
seleccionado, ordenadas por hora. Cada fila tiene la hora, un punto de color
(ámbar = reservada, rojo = en servicio, mismos colores que ya usa el resto del
panel), el nombre del cliente, la mesa con icono, y las personas en una
insignia. Un clic abre esa reserva para gestionarla — mismo callback
`onEditReservation` que ya usan el plano y la agenda mensual, no un camino nuevo.

Respeta el mismo filtro de turno que el plano (COMIDA / CENA / TODO): cambiar
el turno arriba cambia también esta lista, para que ambos cuenten la misma
historia. Estado vacío con mensaje si no hay nada ese día/turno. La lista se
recorta con scroll interno cuando hay más filas de las que caben, sin empujar
el resto del panel — probado con 10 reservas simultáneas.

Se insertó en la barra lateral (`App.tsx`), como hermana de la tarjeta "Estado
de Ocupación" dentro del mismo contenedor — se muestra en todas las pestañas,
igual que esa tarjeta ya hacía.

### Verificación (local, sin desplegar)

En el navegador, con datos reales sembrados y luego borrados: la lista aparece
con el conteo correcto, cambia con el selector de turno, un clic en una fila
abre exactamente esa reserva con sus datos, el estado vacío se ve bien al
cambiar a un día sin reservas, y con 10 filas el scroll interno funciona sin
romper el layout. Typecheck y build limpios. Sin errores en consola.


---

## Sesión 2026-09-02 (continuación) · Cierre del hueco de los 10

Tras el arreglo de la silla extra quedó un hueco señalado: un grupo de **exactamente
10** no cabía físicamente (mesa de 8 + 1 silla = 9, no 10) pero tampoco disparaba
`GRUPO_GRANDE`, que exigía *más de* 10. El restaurante eligió cerrarlo bajando el
umbral a "10 o más" en vez de ampliar el margen de sillas.

`GRUPO_GRANDE` en `agente.js`: `n > GRUPO_GRANDE` → `n >= GRUPO_GRANDE`. El mensaje
que Marta dice se ajustó para seguir siendo cierto: *"para grupos de más de 10..."*
pasó a *"para grupos de 10 personas o más..."*.

Verificado con `scripts/test-silla-extra.js` (ampliado): 10 personas ya escala a
humano y notifica al equipo (probado con `transferToHuman`), sin intentar guardar
una reserva que iba a fallar. 9, 11 y un grupo normal de 4 se comprobó que no
cambiaron. Las 44 comprobaciones de las tres sesiones anteriores siguen en verde.

**Pendiente de decidir por el restaurante, no de este cambio**: nada. El hueco
quedó cerrado con la opción 1 de las dos que se plantearon.

**Sigue sin desplegarse**: quedan pendientes ajustes estéticos de la app antes de
subir este commit junto con el de la silla extra.


---

## Sesión 2026-09-02 · La llamada de los 9 del cumpleaños, y la silla que faltaba

Se pidió verificar la llamada de Vapi `b8d57e4a-925b-48f9-97c2-e49c44ec30ae`. Ese
ID no existe en la cuenta del restaurante (solo hay 2 llamadas en total), pero la
del 1 de septiembre a las 15:52 coincide con la descripción: cumpleaños, 9
personas, viernes. Con esa se investigó.

### Lo que pasó en la llamada real

1. Marta consulta 22:00 para 9 → `disponible:false`, correcto.
2. **Se inventa que a las 21:00 sí hay mesa, sin haber llamado a `checkAvailability`
   para esa hora.** No es un fallo de la app: es el modelo improvisando.
3. Intenta guardar a las 21:00 → `sin_mesa`. Prueba 20:30 → también `sin_mesa`.
4. El cliente, ya molesto («¿qué pasó? antes me dijiste que había disponibilidad»),
   recibe al fin la explicación real y una oferta de pasar con el equipo.
5. El cliente rechaza y cuelga sin reservar. **Reserva perdida.** Sin datos
   huérfanos en la base — la reserva nunca llegó a guardarse.

### Por qué: la lógica «unir mesas / silla extra» no existía

Se revisó el código (`escribir.js`/`agente.js`), el guion en vivo de Marta (27.892
caracteres, sin una sola mención a 9 personas, sillas o unir mesas) y el registro
de cambios completo. **Lo estipulado nunca se construyó**, ni en el backend ni en
el guion. El único mecanismo real era `GRUPO_GRANDE` (más de 10 → humano), que 9
no dispara — por eso el sistema intentaba una mesa individual, fallaba siempre
(la mesa más grande tiene 8 plazas), y Marta acabó ofreciendo el escalado por su
cuenta, no por una regla codificada.

### La solución, acordada con el restaurante

Se preguntó el criterio exacto: **no combinar mesas**, solo usar la mesa más
cercana por debajo añadiendo como mucho una silla. `buscarMesaLibre()` en
`escribir.js` ahora, cuando ninguna mesa llega sola, prueba la de mayor capacidad
que quede a 1 plaza o menos del grupo (`SILLAS_EXTRA_MAX = 1`, documentado en el
código como estipulado). Si la usa, lo anota:

- en las **notas de la reserva**, para el personal: *"(Mesa 6: añadir 1 silla
  extra para el grupo de 9)"*
- en el **mensaje que Marta dice**, tanto al comprobar disponibilidad como al
  confirmar — así lo que promete por teléfono es lo mismo que se guarda, y no se
  repite el fallo de esta llamada (inventar disponibilidad sin comprobarla).

No se tocó el guion externo de Marta (`vapi_guion_externo: true`); el `mensaje`
que ella lee es generado por la app, no por su prompt.

### Un hueco que queda, señalado y no cerrado

Con el tope de 1 silla, **10 personas sigue sin caber en ninguna mesa** (8 + 1 =
9, no 10) y **10 tampoco dispara `GRUPO_GRANDE`** (que exige más de 10). Un grupo
de exactamente 10 sufre hoy el mismo fallo que el de 9 sufría antes de este
cambio. No se tocó porque el restaurante pidió específicamente la solución de 1
silla para el caso de 9; ampliar el margen o bajar el umbral de escalada a "10 o
más" es una decisión suya, pendiente.

### Verificación (local, sin desplegar)

`scripts/test-silla-extra.js` (nuevo, 9 comprobaciones) más las 34 de las
sesiones anteriores, las 43 en verde. Incluye una simulación completa del flujo
de voz (`agente.ejecutar`) reproduciendo la llamada real: `check_availability`
ahora sí avisa de la silla antes de prometerla, `create_reservation` la confirma
y dejó la nota correcta en la base. Probado también que un grupo normal de 4
sigue sin verse afectado, que una segunda reserva de 9 a la misma hora se
rechaza (la mesa+silla ya está ocupada), y que 11 personas sigue escalando igual
que siempre.


---

## Sesión 2026-08-20 (tarde) · La agenda vertical, y la mesa que quedaba bloqueada

**El fallo que reportó el restaurante**: si una mesa ya tenía una reserva, no se
le podía añadir otra. Al pulsar la mesa el panel abría SIEMPRE la reserva
existente para editarla, así que una mesa con una comida a las 14:00 quedaba
bloqueada el día entero: no había forma de meterle la cena.

Es un fallo mío del cambio anterior: se construyó el calendario para VER los
pases múltiples y se dejó cerrada la puerta para CREARLOS. Justo el caso para el
que se hizo todo.

**La causa**: `getActiveReservationForSelectedTable()` devuelve la primera
reserva viva de la mesa y `ReservationModal` la tomaba directo de la prop, sin
forma de cambiar de modo sin cerrar la ventana.

**El arreglo**: el modal ahora tiene estado propio, `reservaActiva`. Nace de la
prop, pero a partir de ahí manda lo que el usuario elija dentro. Con eso se puede
saltar de una reserva a otra, o a una nueva, sin cerrar nada.

### El calendario pasa a ser una agenda vertical

Se rehízo `TimelineMesa` como pidió el restaurante: columna de horas en filas de
30 minutos y bloques dibujados **a escala** encima, en vez de la rejilla
horizontal de fichas anterior. La rejilla funcionaba, pero no se parecía a la
agenda que habían enseñado como referencia; esa decisión se había tomado sin
consultarles.

Es interactiva en los dos sentidos:

- pulsar una hora libre lleva la reserva que se está creando a esa hora
- pulsar un bloque ocupado abre ESA reserva para editarla
- un botón «Nueva reserva en esta mesa» empieza una desde cero

Se pliega desde la cabecera, que siempre enseña el resumen («2 reservas ese
día»), porque desplegada ocupa bastante alto.

**Detalle que se coló y se corrigió de paso**: al crear una reserva nueva el
formulario saltaba a la fecha de HOY. Si estabas viendo el plano del sábado y
añadías una reserva, nacía para hoy. Ahora hereda el día que se está mirando
(prop `fechaPorDefecto`).

### Verificación (local)

Reproducido el caso exacto del restaurante: mesa con comida a las 14:00–16:00.

- Al abrir la mesa sigue abriendo esa reserva (correcto, es lo más frecuente)
- «Nueva reserva en esta mesa» → título cambia, formulario en blanco, **fecha
  intacta**, y el bloque de la comida sigue visible como contexto
- Pulsar 21:30 en la agenda → el campo Hora pasa a 21:30
- Pulsar el bloque de la comida → vuelve a editarla
- Guardada la cena: **las dos reservas quedan en la Mesa 1** (mesa_id 17),
  comprobado en Supabase
- Con las dos puestas, la agenda muestra ambos bloques y una tercera a las 20:30
  avisa: «De 20:30 a 22:30 choca con la reserva de ZZUI Cena (21:00–23:00)»
- Sin errores en consola. Datos de prueba borrados.

**Desplegado** el 2026-09-03 (commit `2c4f2e5`, junto con los tres cambios de la
sesion anterior que quedaron esperando: la agenda vertical interactiva, la
silla extra para grupos de 9, y el cierre del hueco de los 10). Verificado en
produccion real: modo claro y vuelta a oscuro correctos en el plano y en
Configuracion, mas los tres cambios anteriores reprobados por API (9 personas
crea con silla, 10 personas va a humano, endpoint de horario responde). Cero
residuos de prueba.

**Desplegado** el 2026-08-20 (commit 3bac8a3). Verificado en produccion: dos pases
en la misma mesa se crean (14:00-16:00 y 21:00-23:00), un tercero a las 22:00 se
rechaza con "Esa mesa ya la tiene ZZPROD Cena en ese horario", y en el panel real
el ciclo completo funciona: abrir la mesa -> Nueva reserva (fecha intacta) ->
elegir hora en la agenda -> volver a la reserva anterior pulsando su bloque.


---

## Sesión 2026-08-20 · Limpieza de los flujos huérfanos de n8n

Quedaban **16 workflows activos** en n8n, ocho parejas «original + copy», restos de
la migración a la app y de un intento paralelo abandonado el 30 de julio. Uno de
ellos (WF15) es el que se disparó en bucle y quemó créditos.

**Cómo se distinguió lo vivo de lo muerto**, que era lo delicado: los flujos que
la app llama de verdad tienen una ruta de webhook **con nombre**; los duplicados
escuchan en un **UUID** que no llama nadie. Se comprobó contra el código: la app
solo invoca tres URLs, todas en `src/services/notificaciones.js`.

**Se conservan activos** (los tres que usa la app para avisar por WhatsApp):

| Flujo | Ruta |
|---|---|
| WF07 - confirmacion_whatsapp | `/webhook/confirmacion-whatsapp` |
| WF05b - notificacion_cancelacion | `/webhook/notificacion-cancelacion` |
| WF06b - notificacion_modificacion | `/webhook/notificacion-modificacion` |

**Desactivados y etiquetados «no está en uso»** (13): WF01, WF02, WF05, WF06 y
WF15 —herramientas del agente de voz de cuando Marta hablaba con n8n, hoy las
sirve la app en `/vapi/tools`— más los ocho duplicados «copy».

Se desactivan, **no se borran**: siguen ahí para consultarlos. Mover a una carpeta
no se pudo hacer desde aquí (n8n no expone crear ni mover carpetas por MCP);
queda pendiente arrastrarlos a mano en la interfaz.

**Verificación sin gastar ejecuciones**: se hizo un GET a los tres webhooks vivos.
Los tres responden «This webhook is not registered for GET requests. Did you mean
to make a POST request?», que prueba que siguen registrados para POST sin
dispararlos —lanzarlos habría enviado WhatsApps reales a clientes.

**Dos cosas que salieron de paso:**

1. Los nodos de los flujos desactivados llevan la `service_role` de Supabase
   **en claro** en las cabeceras. Desactivarlos reduce la superficie, pero no
   sustituye a rotar la clave (pendiente, pospuesto a propósito).
2. Las copias incluían una corrección de formato de teléfono (`aE164`) que los
   originales no tienen. **No es un fallo latente**: la app ya normaliza a E.164
   antes de enviar (`notificaciones.js:49`), así que los vivos reciben el número
   bien formado. La corrección de la copia era de cuando eso no pasaba aguas
   arriba.

---

## Índice del sistema (estado actual)

**Qué es**: recepción para restaurantes. Un agente de IA («María») atiende el
teléfono y WhatsApp, gestiona reservas contra disponibilidad real, y un panel
web deja al equipo verlo y editarlo todo en tiempo real. Multi-restaurante: cada
local tiene su acceso, sus datos y su configuración, aislados de los demás.

| Pieza | Dónde vive |
|---|---|
| Backend (Express, Node ≥20) | `src/` |
| Panel web (React 19 + Vite + Tailwind) | `app/` |
| Scripts de mantenimiento | `scripts/` |
| Base de datos | Airtable: una base por restaurante + base central `Registro` |
| Alojamiento | Railway, desde la rama `main` |
| Repositorio | `github.com/jhomygames/prueba-restaurant` |

**Estructura del backend**

```
src/
  server.js                    entrypoint; monta los routers y sirve el panel
  routes/
    auth.js                    login por restaurante (JWT + bcrypt)
    staffApi.js                CRUD del panel (mesas, reservas, clientes, carta)
    settingsApi.js             pestaña Configuración (Vapi, WhatsApp, plataformas)
    vapiTools.js               webhook de herramientas del agente de voz
    whatsapp.js                webhook de WhatsApp + bucle de Claude
    callSim.js                 simulador de llamada del panel
    internalJobs.js            recordatorios, reseñas y sincronización (los llama Make)
    integrations.js            webhook público de plataformas externas
  services/
    airtableClient.js          cliente REST de Airtable (baseId obligatorio) + quote()
    registry.js                resuelve qué restaurante es cada petición
    secretBox.js               cifrado AES-256-GCM y comparación segura
    reservations.js            disponibilidad, alta y cancelación; turno y código
    customerMemory.js          ficha de clientes habituales
    menuService.js             carta con caché por restaurante
    toolDispatcher.js          ejecuta las herramientas del agente
    transferToHuman.js         avisa al encargado por WhatsApp
    vapiAdmin.js               crea y actualiza el agente de voz en Vapi
    phone.js                   normaliza teléfonos y detecta el mismo número
    allergens.js               saca alérgenos estructurados del texto libre
    history.js                 traza de cambios de las reservas
    connectors/                plataformas de reservas externas
      index.js                 pipeline común (dedupe, asignación de mesa…)
      demo.js                  plataforma simulada, para pruebas
      thefork.js               adaptador de TheFork
      n8n.js                   acepta el formato de una tabla de Supabase
  config/
    tools.js                   las 6 herramientas del agente
    voicePrompt.js             instrucciones de María (compartidas con Vapi)
    menu.json                  carta original; hoy es semilla y respaldo

scripts/
  provision-restaurant.js      alta completa de un restaurante nuevo
  add-integration-fields.js    campos de conector (retroactivo)
  add-n8n-fields.js            turno, código, LOPD e Historial (retroactivo)
  import-n8n-csv.js            trae los datos históricos de Supabase
  test-thefork-parser.js       pruebas sin red ni credenciales
```

**Ramas**

- `main` — versión estable, la que Railway despliega.
- `dev/integracion-n8n-vapi` — trabajo en curso: adaptación de n8n y entrada de Vapi.
- `dev/integraciones-terceros` — ya fusionada en `main`.
- Etiqueta `stable-2026-07-27-multitenant` — punto de retorno seguro.

---

## Sesión 2026-08-18 · El calendario de la mesa y el horario de servicio

Dos peticiones del restaurante: ver la ocupación de una mesa al hacer una
reserva, y poder configurar el horario de apertura desde el panel. Al ir a
hacerlo aparecieron **tres defectos** que habrían hecho que el calendario
enseñara una cosa y el sistema hiciera otra. Se arreglaron primero.

### Los tres defectos

**1. La mesa elegida se tiraba a la basura.** `POST /api/reservations` construía
la llamada a `crearReserva()` sin pasar `b.tableId`, así que el backend repartía
por su cuenta. Se abría el modal desde la Mesa 3 y la reserva podía acabar en la
Mesa 1. Con un calendario por mesa esto era insostenible.

**2. Una reserva se trataba como un instante, no como un tramo.** La detección de
choques era `aMinutos(r.hora) === aMinutos(hora)`: solo consideraba ocupada una
mesa si otra reserva empezaba **a la misma hora exacta**. Una reserva a las 17:00
con dos horas de duración no impedía otra a las 18:00 en la misma mesa. Ahora se
comparan tramos con `seSolapan()`, con el **final excluido**: una que acaba a las
19:00 y otra que empieza a las 19:00 no chocan, porque la mesa se acaba de
levantar. Con el final incluido no se podrían encadenar pases en hora punta.

**3. `PATCH /api/reservations/:id` no comprobaba nada.** Escribía directo en la
tabla: se podía editar una reserva y ponerla a las tres de la madrugada o encima
de otra. Solo el POST validaba. Ahora revalida horario y solape cuando cambia
fecha, hora, pax, mesa o duración — **con una excepción deliberada**: cambiar solo
el estado (sentar, completar, anular) se salta la revisión, porque sentar a un
comensal que ya está en la puerta no puede fallar porque el reloj diga que cerró.

De paso se corrigió que el turno se calculaba con `b.date || "1970-01-01"`: editar
solo la hora resolvía el turno contra una fecha inventada.

### La duración sube al servidor

Vivía solo en el `localStorage` del navegador, así que el backend no la conocía y
las reservas de voz no participaban en el cálculo de solapes. Ahora es del
restaurante: `restaurantes.duracion_reserva_min` (por defecto 120). Una reserva
sin duración propia guarda `null` y **hereda** la del local, así que cambiarla en
Configuración afecta también a las ya hechas. `escribir.duracionDe()` la busca
sola en vez de pedirla por parámetro: hay cuatro caminos que crean reservas
(panel, voz, WhatsApp, plataformas) y basta con que uno se olvide de pasarla para
que sus reservas dejen de contar, en silencio.

### Horario de servicio configurable

El motor ya existía (`horario.js` + tabla `turnos`) y ya bloqueaba desde el 8 de
agosto; lo que no había era forma de tocarlo sin SQL. Nuevo `GET/PUT
/api/settings/turnos` y una tarjeta en Configuración, la primera de la pantalla.

Detalle que hace que funcione o no: el PUT llama a `horario.invalidar(slug)`.
Sin eso la caché de cinco minutos seguiría sirviendo el horario viejo, el usuario
guardaría, probaría al momento y parecería que no ha servido de nada. Lo mismo en
el navegador: `onHorarioGuardado` refresca los turnos del plano, porque el
calendario se dibuja con los que se cargaron al arrancar.

Se restringe `nombre` a `comida` | `cena` a propósito: `types.ts` declara
`shift?: 'comida' | 'cena'` y la barra de turnos del plano se construye sobre eso.
Se pueden tener varias franjas del mismo turno (comida L-V 13:00–16:00 y comida
S-D 12:00–17:00), pero no inventar nombres. `hora_fin` es la **última hora
reservable**, no el cierre de cocina, y la UI lo dice con esas palabras: quien
configure 23:30 pensando que es el cierre serviría mesas hasta la 01:30.

**A Vapi no se le tocó nada.** Marta no decide horarios: llama a una herramienta
de la app, y es la app la que consulta `turnos`. Cambiar el horario en el panel lo
respeta en la siguiente llamada. Es la mitad del motivo por el que se eligió la
opción C en su día.

### El calendario (`TimelineMesa.tsx`)

Ocupación de una mesa en un día, en casillas de 15 minutos. **Solo se dibujan las
horas en las que se abre**: el hueco entre comida y cena no sale en gris, no sale.
Es la forma más clara de enseñar el horario y coincide con lo que el servidor va a
aceptar. Los días sin turno dan un aviso de cerrado con el camino a Configuración.

Además de los tramos ocupados marca los huecos **donde no cabe**: a las 20:00 con
120 minutos no cabes si hay algo a las 21:00, aunque las 20:00 estén libres.
Avisar después de elegir sería hacerle perder el tiempo a quien está delante.
Reutiliza `horaDeSalida()` de `turnos.ts`, la misma con la que el plano calcula
los pases. Pinta; no decide: el servidor revalida al guardar.

### Los errores del servidor por fin se leen

`api.ts` aplastaba el cuerpo del error contra un string y `App.tsx` mostraba
«No se pudo guardar la reserva en Supabase. Revisa la conexión.» — que además era
mentira. Ahora `ApiError` conserva `codigo`, `status` y `cuerpo`, y el panel
enseña lo que dijo el backend: «Esa mesa ya la tiene Alberto en ese horario.»

### Verificación (local, sin desplegar)

Tres baterías nuevas, contra Supabase real y limpiando siempre lo que crean:

- `scripts/test-solapes.js` — 12 comprobaciones de tramos, horario y reparto
- `scripts/test-patch-reserva.js` — 9 sobre el PATCH, incluida la excepción de estados y el 404 entre restaurantes
- `scripts/test-turnos-api.js` — 13 sobre validaciones y, la que importa, que la caché se invalida

Las 34 en verde. Verificado además en el navegador: bloques ocupados con nombre y
tramo, clic en un hueco que sincroniza el campo Hora, aviso de choque en rojo,
rechazo real del servidor al forzarlo, aviso de cerrado al quitar el miércoles, y
el calendario refrescándose sin recargar la página.

**Dos fallos encontrados durante las pruebas y corregidos**:

1. Tras guardar el horario, el calendario seguía con el horario viejo hasta el
   siguiente sondeo. Mismo problema que la caché del servidor, pero en el
   navegador. Se resolvió con `onHorarioGuardado`.
2. **Las reservas que pasaban de medianoche no contaban como ocupadas.** El
   calendario calculaba el final con `horaDeSalida()`, que devuelve la hora ya
   envuelta ("01:30"), y al reconvertirla daba **90 minutos en vez de 1530**. Una
   mesa que entraba a las 23:30 aparecía libre. Ahora el final se suma en crudo,
   igual que en el servidor; envolver es cosa de la función que pinta.

### La cocina cierra, la sala no

Aclaración del restaurante después de la primera entrega: el horario es de
**servicio de cocina**, no de cierre del local. Una mesa que entra a la última
hora sigue ocupada después, y el local sigue abierto.

El backend ya se comportaba así (el horario solo controla la hora de ENTRADA; la
ocupación no se recorta), y se comprobó: una reserva a las 23:30 con 2 h se
guarda como 23:30→01:30, y una sobremesa de 4 h hasta las 03:00, ambas aceptadas.
Lo que estaba mal era lo que la pantalla decía. Ahora:

- La tarjeta se llama **«Horario de servicio de cocina»** y el campo dice
  «Última entrada, no el cierre».
- Cada franja del calendario se rotula «últimas entradas».
- Cuando una reserva se alarga más allá de su franja se anota debajo: *«↳ Lucía
  sigue en mesa hasta las 01:30, después de la última entrada de cena»*. Sin esto
  la mesa desaparecía al llegar al borde de la rejilla y parecía libre.
- El pie añade «acaba después del cierre de cocina, y no pasa nada», para que
  nadie crea que va a fallar al guardar.

Tres comprobaciones nuevas en `test-solapes.js` fijan este comportamiento (15 en
total en ese script).

**Desplegado** el 2026-08-19 (commit `ece4940`, merge fast-forward a `main`).

Verificado en producción por HTTP: los 9 casos del PATCH, el endpoint nuevo de
horario, la mesa respetada, los choques por tramo, el rechazo fuera de horario
con su frase de apertura, y la sobremesa que pasa de medianoche. Verificado
además en el panel real: bloques ocupados con nombre y tramo, la nota de cola
(«sigue en mesa hasta las 01:30»), el aviso de choque y el mensaje del servidor
al forzar el guardado.

**Lo que NO se pudo verificar end-to-end**: el webhook `/vapi/tools`. Su secreto
de producción no está en el `.env` local —y así debe ser—, así que devuelve 401
desde aquí. La lógica de horario es compartida y sí quedó comprobada por la API
del panel; queda pendiente una llamada real a Marta como comprobación definitiva.

**Encontrado de paso, ajeno a este cambio**: el simulador de llamada
(`POST /api/call/agent`) responde 500 en producción porque la `ANTHROPIC_API_KEY`
de Railway está caducada («API key is invalid»). No afecta al canal de voz real,
que va por Vapi, pero deja el simulador del panel inservible.

**Limpieza**: se borraron las 8 reservas de prueba residuales de sesiones
anteriores («Prueba Dialecto», «Prueba Produccion», del 28/07 y 09/08). La base
queda con 23 reservas, todas reales.

**Fuera de alcance, decidido a propósito**: turnos que cruzan medianoche (exigen
otro modelo de datos, no un parche), festivos y cierres puntuales, y arrastrar
bloques en el calendario para mover una reserva.

---

## Sesión 2026-08-09 · Vapi apuntado a la app, y revisión de seguridad

**Vapi ya habla con la app.** El asistente de El Rincón Venezolano
(`e05a8f76-…`) tiene sus herramientas apuntando a `/vapi/tools`. Verificado con
una llamada simulada: `check_availability` resolvió «mañana» a 2026-08-10, dio
la fecha hablada correcta y detectó el turno de cena.

### El corte de Railway

Se acabó el crédito de prueba y Railway apagó el servicio: **todas** las rutas
devolvían `Application not found` — un 404 de la plataforma, no de la app. Se
pasó a plan Hobby. Al volver, `/api/settings` seguía dando
`Cannot read properties of undefined (reading 'accountSid')`: Railway servía el
**último build completado**, no el commit ya subido. Un commit vacío forzó la
reconstrucción y se arregló solo.

Lección: cuando producción falla justo después de un corte de plataforma, antes
de tocar código hay que confirmar **qué versión se está sirviendo**.

### Revisión de seguridad e integridad

Lo que está bien: el aislamiento entre restaurantes de `supabaseClient` (tenant
obligatorio, escrituras filtradas por restaurante *además* del id), el panel y
los jobs internos rechazan sin credenciales (401), los secretos se guardan
cifrados y nunca vuelven al navegador, la firma de Twilio se valida, y ni `.env`
ni las credenciales están versionados.

Lo que no, por orden de gravedad:

1. **`/vapi/tools` no autentica a nadie.** `VAPI_WEBHOOK_SECRET` no está puesto,
   y el código lo trata como opcional a propósito para no tumbar un agente en
   activo. Comprobado: responde 200 sin credencial alguna. El assistant id no es
   un secreto — se ve en el panel de Vapi y lo devuelve nuestra propia
   `/api/settings` —, así que cualquiera que lo tenga puede crear, modificar y
   cancelar reservas. **Es el fallo más grave del sistema ahora mismo.**
2. **WhatsApp e integraciones siguen sobre Airtable.** `whatsapp.js` e
   `integrations.js` no se migraron: usan `registry.js` y `toolDispatcher.js`.
   Escribirían en Airtable mientras todo lo demás vive en Supabase. Con la
   arquitectura C WhatsApp lo lleva n8n, así que la ruta puede estar sin uso —
   pero está viva y escribiría en la base equivocada.
3. **`whatsapp_chat_historial` sin protección de filas.** Ahora tiene 0 filas
   (se limpió), así que no hay fuga activa, pero se volverá a llenar de
   conversaciones reales legibles con la clave pública.
4. **`resolver_restaurante` y `check_existing_reservation` las puede ejecutar
   cualquiera** (SECURITY DEFINER, rol `anon`). La segunda revela si un teléfono
   tiene reserva un día dado.

Pendiente por decisión del usuario: rotar la `service_role` (aplazado otra vez)
y la pasada de seguridad/autenticación del final del proyecto.

## 2026-08-09 — Revisión de seguridad e integridad

Hecha atacando el sistema, no leyendo el código: con la clave pública real y
con un segundo restaurante creado para intentar acceder al primero.

**Lo que estaba abierto y ya no:**

| Qué | Cómo se comprobó |
|---|---|
| `whatsapp_chat_historial` sin protección de filas | Se **escribió** una fila con la clave pública (HTTP 201) |
| `check_existing_reservation` pública | Respondía si un teléfono tenía reserva un día dado |
| `resolver_restaurante` pública | Devolvía el restaurante de un assistant de Vapi |
| Las 13 funciones SQL, abiertas | Todas ejecutables sin autenticar |
| Webhook de WhatsApp fallaba abierto | Sin auth token daba por buena cualquier petición |

Detalle que casi se cuela: **revocar de `anon` no bastó**. En Postgres las
funciones nacen con `EXECUTE` concedido a `PUBLIC`, y ese permiso alcanza a
todos los roles. Se vio porque las funciones seguían respondiendo después de
revocar. Hubo que revocar de `PUBLIC` y conceder a `service_role`.

**Un fallo de integridad, no de seguridad:** `DELETE` de una mesa de otro
restaurante respondía `ok:true` sin borrar nada. El filtro hacía su trabajo,
pero la respuesta decía lo contrario. Ahora devuelve 404, igual que `PATCH`.

**Lo que resistió:** insertar, modificar o borrar en masa con la clave pública
(la protección de filas los frena), y el aislamiento entre restaurantes en
leer, modificar y borrar. Verificado mesa a mesa: 25 reservas y 17 mesas
intactas después de intentarlo.

**Se descubrió que `src/routes/whatsapp.js` no está en uso y sigue sobre
Airtable.** Importa `registry` y `toolDispatcher`, los viejos. Si recibiera un
mensaje real escribiría la reserva donde el panel no la ve. Queda documentado
en el propio fichero y con la firma fallando cerrado.

**Sigue pendiente por decisión del usuario:** rotar la `service_role`, que está
en texto plano en los nodos de n8n.

## 2026-08-09 — Plantas, plano en la base, taburetes y rejilla

**Plantas del local.** Un restaurante de dos pisos tenía un solo lienzo con
todo mezclado. Ahora hay plantas con nombre, cada una con sus mesas, sus zonas
y su decoración. El selector solo aparece si hay más de una. Borrar una planta
**no** borra lo que hay encima: pasa a otra. Perder mesas con sus reservas
colgando por un clic sería desproporcionado.

**El plano pasa a Supabase.** Las decoraciones vivían solo en el `localStorage`
del navegador: el plano era distinto en cada dispositivo y se perdía al
limpiarlo. Se suben solas la primera vez y se borra la copia local. De paso, el
botón "Restaurar por defecto" deja de tocar la decoración: desde que el plano
es real, "restaurar" habría sido borrar el plano del restaurante.

**Taburetes sueltos.** La barra era UNA mesa con N taburetes, así que reservar
el asiento 2 ocupaba los cuatro. Ahora el taburete es una mesa de una plaza y
el mostrador es decoración, que es como funciona una barra de verdad.

**Rejilla ajustable.** Se redondeaba siempre al 1% —saltos de unos seis
píxeles— sin forma de afinar. El paso baja a medio punto y el imán se apaga con
un botón.

Detalle que evita un susto futuro: un modelo retirado ya no se convierte en
otra cosa en silencio. `barra` se traduce a `taburete` en vez de caer en la
mesa cuadrada por defecto.

## 2026-08-09 — El plano: turnos, pases y muebles dibujados

**Turnos.** Un día no es un bloque, son dos servicios. La mesa reservada a las
dos de la tarde salía ocupada también para la cena, que es justo cuando está
libre. Selector Comida/Cena/Todo que arranca en el turno que toca a esa hora.

**Pases por mesa.** Dentro de un turno una mesa se ocupa varias veces. Ahora lo
marca: `+N` si hay más pases después, y `!` en rojo si se pisan (el siguiente
entra antes de que acabe el anterior). Al pulsarlo se abre la reserva que hay
que mover — en un choque, la que llega tarde. La hora de salida sale de la
duración configurada del servicio, que ya existía en Ajustes.

**Muebles.** Once modelos vistos desde arriba (redonda, cuadrada, rectangular,
ovalada, corrida, reservado, rincón, esquina corrida, esquina mixta, alta,
barra), al convenio de los planos de arquitecto. Las sillas salen de la
capacidad: cambiar el aforo cambia el dibujo. El color lo pone el estado, vía
`currentColor`. La columna `modelo` admite vacío, así que las 17 mesas que ya
existían se deducen de su forma y no hubo que tocarlas.

**Decoraciones.** Plantas, sofás y barras pasan a ser silueta pura: sin nombre
encima (sigue en el tooltip) y sin la caja de color que las enmarcaba. Sofá y
barra dejan de ser iconos de librería y se dibujan como muebles que se estiran
hasta llenar su hueco.

Tres fallos que aparecieron al probar, todos invisibles desde el código:

- El aviso flotante capturaba el ratón sin tener nada que pulsar y dejaba
  muerta la barra de arriba durante sus cinco segundos. Ahora lleva VER y
  CERRAR, y solo los botones reciben el ratón.
- El modelo de mesa se veía cambiado pero **no se guardaba**, y la petición
  devolvía 200. Era el servidor local sirviendo código anterior a la columna
  nueva. Verificado después de punta a punta: selector → API → Supabase.
- Las siluetas se contrarrotaban (venía de mantener el nombre derecho) y una
  barra de 260×35 salía de canto, ocupando el 13% de su hueco.

## 2026-08-09 — `/vapi/tools` deja de estar abierto

Era el agujero más serio del sistema, y pasó a ser urgente en cuanto la voz
empezó a entrar por ahí: el id del agente no es secreto —lo devuelve la propia
pantalla de Configuración— así que cualquiera con él podía crear, cambiar y
anular reservas del restaurante.

Las 7 herramientas de Vapi mandan ahora un secreto compartido en la cabecera
`x-vapi-secret`, y la app lo exige. Verificado en producción: sin cabecera 401,
con cabecera equivocada 401, con la correcta 200. Y confirmado con una llamada
real (RES-555776-938, con Mesa 1 asignada).

El orden fue deliberado —primero el secreto en Vapi, después la variable en
Railway— para no dejar una ventana rechazando llamadas de clientes. Lo que sí
faltó fue comprobar **antes** que Vapi había guardado el secreto: su API no lo
devuelve ni expone ninguna marca, así que hubo un rato en que el teléfono podría
haber estado mudo sin saberlo. Se resolvió con una llamada de prueba, que es lo
único concluyente. Para la próxima vez: probar la llamada antes de activar la
variable, no después.

`/health` informa ahora en `vapiToolsProtegido` de si la protección está activa.

## 2026-08-09 — El agente de voz pasa a escribir en la app

Resuelto el misterio de las reservas sin mesa. **El teléfono nunca pasaba por
nuestro agente.** El número +34910000000 estaba atado a otro agente, "Lumos
Automation Marta", cuyas herramientas apuntaban a n8n. Sincronizamos el agente
equivocado: el nuestro estaba perfecto, pero nadie le llamaba.

Marta tiene un guion escrito y afinado durante meses, y el usuario quiso
conservarlo. Así que **no se tocó ni una coma**: se repuntaron sus 7
herramientas de n8n a `/vapi/tools`, y se añadió `dialectoMarta.js`, que
traduce su vocabulario (`saveReservation`/`fecha`) al nuestro
(`create_reservation`/`date`) y devuelve las respuestas con los campos que su
guion lee (`disponible`, `fecha_hablada`, `cliente_conocido`, `GRUPO_GRANDE`).

De paso aparecieron dos cosas rotas de antes:

- **`modifyReservation` no tenía destino.** Era una herramienta de tipo función
  sin URL: cuando Marta intentaba modificar una reserva, la llamada no iba a
  ninguna parte. Ahora funciona.
- **`find_reservation` no buscaba por nombre**, aunque su guion lo usa cuando el
  teléfono no encuentra nada — justo cuando el cliente se queda sin salida.

Verificado en producción de punta a punta: reserva creada **con mesa asignada**
y "celiaco" convertido en el alérgeno "Gluten". La prueba se anuló al terminar.

Protección añadida: `vapi_guion_externo` en `restaurantes`. El botón de
sincronizar guion del panel habría sustituido el guion de Marta por la
plantilla genérica, y Vapi no guarda versiones anteriores. Ahora se niega.

Punto de retorno documentado en `VOLVER_ATRAS_VAPI.md`, con respaldo completo
de la cuenta de Vapi en `respaldos-vapi/` (fuera de git).

### La reserva de prueba que salió sin mesa

El usuario hizo una llamada de prueba (RES-997748-032, Marcos, 10-08 a las 21:00)
y la reserva se guardó **sin mesa asignada**. No es un fallo de la app: **esa
reserva no la escribió la app**.

La prueba está en los datos. `crearReserva` siempre rellena `origen`, y cuando no
hay mesa libre **rechaza** la reserva (`sin_mesa`) en vez de guardarla coja. La
fila tiene `origen: null` y `mesa_id: null`, combinación que nuestro código no
puede producir. Mirando el histórico entero: **ninguna de las 12 reservas tiene
mesa**, porque todas las escribió n8n, que nunca tuvo lógica de asignación — el
vacío exacto que motivó la arquitectura C.

La llamada se hizo antes de sincronizar el asistente, así que fue a n8n.

**Verificación pendiente:** repetir la llamada y comprobar que la reserva sale
con mesa y `origen: "voz"`. Si vuelve a salir sin mesa, n8n sigue en el camino de
la llamada y hay que sacarlo.

**A decidir:** la app ahora rechaza la reserva si no hay mesa libre. Es más
correcto que guardarla sin asignar, pero es un cambio de comportamiento.

### Pedido para la próxima sesión (plano por turnos)

1. **Ver el plano por turno** (comida / cena), no solo por día: hoy se mezclan
   las reservas de ambos servicios.
2. **Varios pases por mesa en el mismo turno.** Una mesa se ocupa dos o tres
   veces en una cena, y el plano no lo refleja: hace falta ver que una mesa tiene
   otra reserva más tarde. Parte de `duracion_min` (el tiempo estimado para
   liberar la mesa), que hoy se guarda **siempre a null** — habrá que darle valor
   por defecto antes de poder calcular los pases.

---

## Sesión 2026-08-08 (noche) · Supabase en producción

La migración está desplegada y verificada. El camino tuvo dos vueltas atrás que
conviene tener escritas.

### Producción llevaba rota desde la sesión anterior

Al ir a desplegar se descubrió que **el código de Supabase ya estaba subido**,
de un push anterior, pero Railway no tenía las credenciales: el panel devolvía
500 en el login y el equipo llevaba tiempo sin ver sus reservas.

**Error de método**: se dio por hecho que "no estaba desplegado" sin
comprobarlo. Había que haber mirado el estado real de producción antes de
asumirlo, no después.

Se restauró el servicio revirtiendo **solo los dos commits de las rutas**, y
dejando intacta toda la capa nueva. El criterio: unos minutos con datos algo
desfasados en Airtable son preferibles a un panel que no carga — lo primero se
nota y se explica, lo segundo deja al equipo a ciegas en pleno servicio.

### El diagnóstico que hacía falta

Tras un segundo intento fallido —el usuario había añadido las variables pero el
servidor seguía sin verlas—, se dejó de desplegar a ciegas: `/health` pasa a
informar de **qué variables están puestas**, con su longitud y un aviso si
llevan comillas o espacios pegados. Nunca su valor.

Como decir «FALTA» no basta cuando alguien jura haberla puesto, se añadió
además la lista de **nombres** de variables que contienen «supa». Así «no
aparece» se convierte en «la tienes, pero se llama de otra forma».

Resultó ser más simple: faltaba pulsar Deploy en Railway. Pero el diagnóstico se
queda, porque este problema se repetirá con cada restaurante nuevo.

### Verificado en producción

Panel: login como **El Rincón Venezolano**, 17 mesas, 38 platos, 10 clientes.

Y una llamada real al agente:

- *«¿Tenéis mesa el próximo viernes a las nueve para cuatro?»* → resuelve la
  fecha hablada y confirma disponibilidad.
- *«¿Y a las cinco de la mañana?»* → «A esa hora está cerrado. Ese día abrimos
  de 13:00 a 16:30 y de 20:00 a 23:30».
- *«¿Qué tenéis sin gluten?»* → 21 platos.
- Un assistant desconocido → `restaurante_no_identificado`, sin escribir nada.

### Estado

Commit `b5e06de` en `main`, desplegado. **La app funciona íntegramente sobre
Supabase**: panel, login, agente, escritura y notificaciones.

**Pendiente**: apuntar Vapi a la app (empezando por `check_availability`, la
única de solo lectura) y jubilar los cinco workflows de reservas sin borrarlos.
Y la fase de seguridad al cierre del proyecto.

---

## Sesión 2026-08-08 (tarde) · La app entera sobre Supabase

Se completó la migración: escritura, directorio, login, agente, notificaciones y
panel. **Todo probado en local contra la base real; falta desplegar**, y para eso
hacen falta dos variables de entorno que solo puede poner el usuario.

### Lo que se construyó

| Pieza | Qué hace |
|---|---|
| `repo/escribir.js` | Crear, modificar y cancelar reservas, y la ficha de cliente |
| `repo/restaurantes.js` | Directorio de locales, resolución por Vapi/WhatsApp y login |
| `agente.js` | Ejecuta las herramientas de la llamada; sustituye a `toolDispatcher` |
| `notificaciones.js` | Dispara los avisos de WhatsApp que hasta ahora lanzaba n8n |
| `staffApi.js` | El panel, reescrito sobre Supabase |

### Decisiones que no se leen en el código

- **Se elige la mesa más pequeña que sirva.** Sentar a dos personas en la de
  ocho deja el servicio sin sitio para un grupo que llame media hora después.
- **Al modificar, la reserva original solo se toca si hay dónde ponerla.** Es
  mejor que el cliente conserve la suya a que la pierda por un cambio que no
  cupo.
- **Los alérgenos del cliente se acumulan**, no se sobrescriben: que no
  mencione su alergia en la segunda reserva no significa que se le haya pasado.
- **Cada herramienta devuelve el mensaje en castellano listo para decir.** Así
  la forma de dar un «no» no depende de que el modelo improvise bien ese día.
- **Un aviso que falla nunca tumba la reserva**, y no se envía nada sin
  consentimiento ni sin teléfono.

### Dos fallos propios

**El panel se quedó en blanco.** Reutilicé los traductores del agente asumiendo
que una sola forma servía para los dos. No es así: el agente usa `party_size`,
`customer_name`; el panel usa `pax`, `customerName`, `seats`, `knownAllergies`.
Son dos contratos distintos sobre el mismo dato. Lo delató abrir el navegador y
leer la consola — **las pruebas de API pasaban todas**, porque comprobaban que el
backend respondía, no que el panel supiera leerlo.

**Los números en palabras salían sin tilde.** Construía las decenas pegando
«veinti» + la unidad, y tres llevan acento (veintidós, veintitrés, veintiséis).
El agente los lee en voz alta. Lo cazó la prueba.

### Corrección de algo que ya estaba mal

La resolución de la llamada usaba el `phoneNumberId` de Vapi como respaldo, pero
ese identificador es interno suyo y **nunca lo tuvimos guardado**: ese respaldo
no funcionaba. Ahora usa el número al que llamó el cliente, que sí tenemos.

### Verificado

Contra la base real, con los datos de prueba borrados: cliente de datos y
aislamiento entre locales (en lectura y en escritura), lectura, escritura
completa, directorio y login (con la contraseña de siempre, migrada tal cual),
el agente en una conversación entera —fecha hablada, rechazo a las 05:00, grupo
de 20 al equipo, alta, consulta, cambio, carta sin gluten y anulación—, y el
panel recorriendo sus cuatro pestañas.

Sin regresiones: el parser de TheFork sigue pasando.

### Estado

Commit `3dea7c1` en `main`. **No desplegado.**

**Bloqueado por el usuario**: hay que añadir en Railway `SUPABASE_URL` y
`SUPABASE_SERVICE_KEY`. Sin ellas la app falla al arrancar — se comprobó a
propósito que falla en claro y no en silencio, que es lo correcto, pero
significa que desplegar antes de configurarlas tumbaría producción.

**Después**: apuntar Vapi a la app empezando por `check_availability` (la única
herramienta de solo lectura), y jubilar los cinco workflows de reservas sin
borrarlos.

---

## Sesión 2026-08-08 · Supabase como base principal, y las mesas por día

Dos frentes: arreglar un fallo que el usuario venía notando, y empezar la
migración a Supabase como base única.

### Las mesas se quedaban ocupadas varios días

El fallo reportado era real y tenía **tres capas**:

1. El campo `Estado` de una mesa **no lleva fecha**: describe el servicio en
   curso, pero se usaba como si valiera para cualquier día. El plano pintaba una
   mesa ocupada en TODAS las fechas del calendario.
2. Los contadores de arriba hacían lo mismo — verificado antes de tocar nada:
   el 20 de agosto marcaba *4 ocupadas* por algo que pasó el día 7.
3. **Nadie las liberaba nunca.** Había 9 mesas colgadas entre los dos locales,
   arrastradas de servicios anteriores.

Ahora el estado guardado solo cuenta para hoy; cualquier otro día, lo único que
ocupa una mesa es una reserva de esa fecha. El sondeo las libera una vez al día
tras la medianoche. "Fuera de servicio" no se toca: una mesa averiada sigue
averiada mañana.

**De paso**, ese estado faltaba en el mapeo entre Airtable y el panel, así que
una mesa averiada llegaba como *libre* aunque el backend sí la excluía al
asignar. Dos vistas distintas de la misma realidad.

### Supabase pasa a ser la base principal

El objetivo, en palabras del usuario: que dar de alta un restaurante nuevo sea
copiar lo que ya hay, no crear otra base de datos.

Eso cambia cómo se separan los locales:

| | Airtable | Supabase |
|---|---|---|
| Separación | una **base** por local | una **columna** `restaurante` |
| Alta | crear base, 5 tablas, tipos, enlaces | insertar filas |
| Aislamiento | lo garantiza la infraestructura | **lo garantiza el código** |

Esa última fila es la contrapartida y conviene tenerla presente: Supabase **no
se queja** de una consulta sin filtrar, simplemente devuelve las filas de todos
los locales. Por eso el restaurante es el primer argumento y es obligatorio,
igual que lo era `baseId`: sin él la llamada falla en el acto. Las escrituras
filtran por restaurante **además** del id, así que un id de otro local no
modifica nada. Ambas cosas verificadas contra la base real.

Lo construido:

- **Esquema**: tablas `mesas` (17 filas del plano real), `carta` (38 platos),
  `restaurantes`, `usuarios`, `turnos`; y los campos que le faltaban a
  `reservas` y `clientes`. Todo **aditivo**: no se tocó nada de lo que usan los
  flujos de n8n, así que siguieron funcionando durante el cambio.
- **`supabaseClient.js`** y **`repo/reservas.js`**: acceso a datos y lectura,
  devolviendo las mismas formas que producía Airtable — es lo que permite
  migrar por partes en vez de todo de golpe.
- **`resolver_restaurante()`**: traduce assistant de Vapi, número de WhatsApp o
  teléfono del local a su slug. Vive en la base y no en cada workflow para que
  la regla esté en un sitio. Devuelve NULL si no reconoce nada, a propósito: es
  mejor que n8n vea que no sabe de quién es la reserva a que la escriba en el
  local equivocado.
- **`scripts/alta-restaurante-supabase.js`**: probado, da de alta un local con
  plano y carta en segundos.

### Dos protecciones que solo existían en n8n

Portadas a la app, con pruebas, porque sin ellas apuntar Vapi a la app sería un
paso atrás:

- **Fechas habladas**: *"mañana"*, *"el próximo viernes"* resueltas en código y
  no pidiéndoselo al modelo. Lo que no se entiende devuelve `null` — preguntar
  otra vez es mejor que adivinar mal. Se calcula en la zona del restaurante: con
  husos distintos, "mañana" cae en el día equivocado unas horas cada noche.
- **Horario de apertura**: la app aceptaba reservas a las cinco de la mañana. Se
  modela por turnos y no como un único intervalo porque un restaurante cierra
  entre comida y cena. Un local sin horario configurado no se bloquea.

**Fallo propio**: construía los números en palabras pegando "veinti" + la
unidad, y en español tres llevan tilde (veintidós, veintitrés, veintiséis). El
agente los lee en voz alta, así que se habría notado. Lo cazó la prueba.

### La decisión de arquitectura

Al ir a rehacer los workflows apareció una bifurcación. Se plantearon tres vías
y se eligió la **C**:

- **A** — n8n escribe directo en Supabase: tendría que reimplementar asignación
  de mesa, alérgenos, código y anti-duplicados. Duplicado y sin probar.
- **B** — n8n llama a la app: menos trabajo, pero deja la lógica partida en dos
  para siempre. *Se propuso primero; era la respuesta cómoda, no la mejor.*
- **C** — **elegida**: la voz va directa a la app; WhatsApp y notificaciones se
  quedan en n8n, que hace bien ese trabajo (buffer, mutex, plantillas de Twilio,
  reintento a SMS). n8n no queda como conector de base de datos: queda como capa
  de mensajería.

### Estado

Commit `3e03db7` en `main`. Las mesas por día están desplegadas y verificadas.
La migración a Supabase está a medias **y no afecta a producción todavía**: la
app sigue leyendo de Airtable.

**Pendiente**: capa de escritura sobre Supabase; cambiar los servicios y el
login; que la app dispare los tres webhooks de notificación de n8n; migrar los
datos vivos; y por último apuntar Vapi a la app, empezando por
`check_availability` que es de solo lectura.

**Sigue pendiente de decisión**: `whatsapp_chat_historial` sin protección de
filas, y rotar la `service_role` de Supabase.

---

## Sesión 2026-08-07 · La app se alimenta de Supabase, y se desconecta de Vapi

Cambio de rumbo: las reservas ya no llegan a la app por el canal de voz, sino
leyendo la base de Supabase donde las dejan los flujos de n8n.

### Por qué la llamada de ayer «no se registró»

Se registró — en Supabase. La reserva `RES-335529-185` estaba ahí, creada por
voz. El agente de Vapi seguía apuntando a los workflows de n8n, que escriben en
esa base; la app nunca estuvo en ese circuito. Se comprobó además simulando una
llamada con el formato exacto de Vapi: la reserva de 5 personas apareció en el
panel con mesa, código y alergias. Nuestra parte funcionaba.

### Conector de Supabase

A diferencia de los demás, **va a preguntar en vez de esperar aviso**. Es la
única forma de enterarse de un cambio hecho a mano en la tabla, porque eso no
dispara ningún webhook.

Se trae las reservas de **hoy en adelante, todas**, no solo las nuevas: la tabla
tiene `created_at` pero no `updated_at`, así que filtrar por fecha de creación
perdería justo lo que más importa —una reserva vieja que acaban de cancelar o
mover—. El conjunto de reservas futuras es pequeño por definición.

Reutiliza el traductor del conector de n8n a propósito: la tabla de Supabase y
lo que n8n manda por webhook son la misma forma de datos, y duplicar el mapeo
solo serviría para que un día dejaran de coincidir.

### La clave publicable no servía, y fallaba en silencio

Al probarla devolvía **`200 OK` con lista vacía**. No un error: la tabla tiene
protección de filas y ninguna regla permite leer a esa clave. El conector habría
trabajado «correctamente» trayendo cero reservas para siempre.

Se plantearon tres salidas (clave secreta nueva, la `service_role` actual, o
abrir la tabla a la clave pública). Se descartó la tercera en la propuesta: los
nombres y teléfonos de los clientes quedarían legibles por cualquiera. **El
usuario eligió la `service_role` actual**, que es la que ya está expuesta en los
workflows; queda pendiente rotarla, y entonces bastará con pegar la nueva.

### Sondeo automático dentro del servidor

`autoSync.js`, cada 5 minutos. **No se dejó en Make**, como los recordatorios,
porque el sondeo es la única vía por la que la app se entera de un cambio en
Supabase: colgarlo de un servicio externo, con su propio secreto y su plan
gratuito de dos escenarios, sería un punto de fallo silencioso — si Make deja de
disparar, el panel se queda desactualizado sin que nadie lo note.

Se añadió también un botón de **sincronizar ahora**: al terminar de configurar
una integración no había forma de ver si funcionaba, porque el disparador
periódico vive fuera y el dueño del restaurante no tiene su secreto.

### Dos escrituras inútiles, detectadas al mirar los números

Cada pasada reportaba `actualizadas: 2` sin que nada hubiera cambiado. Al releer
las mismas filas una y otra vez, el pipeline **reescribía todas las reservas** y
volvía a marcar como cancelada una que ya lo estaba. Con tres reservas da igual;
con un servicio lleno son cientos de escrituras cada cuarto de hora. Ahora se
compara antes de escribir. El registro también ignora el estado estable: un
aviso cada cinco minutos diciendo lo mismo tapa lo que importa.

### Desconexión de Vapi

La app deja de gestionar agentes: las rutas que llaman a `api.vapi.ai` responden
409 con explicación, y la tarjeta del panel lo dice en vez de desaparecer sin
más. Reversible con `VAPI_GESTION_HABILITADA=1`.

**`/vapi/tools` sigue vivo a propósito**: es el endpoint que usan los workflows
de n8n que enlazamos en la sesión anterior. Apagarlo los rompería.

### Verificado contra la base real

Se creó una fila de prueba en Supabase (no se tocó ninguna real), y se comprobó
el ciclo completo: **alta** → aparece con mesa y con la alergia extraída del
texto; **modificación** (2 personas 21:00 → 7 personas 22:30) → se refleja;
**cancelación** → se refleja. Después se borró de ambos lados. Dos pasadas
seguidas sin cambios no escriben nada.

En producción: Vapi devuelve 409, el sondeo manual sigue funcionando y
`/vapi/tools` sigue respondiendo.

### Seguridad, pendiente de decisión del usuario

La tabla **`whatsapp_chat_historial` tiene la protección de filas desactivada**:
46 conversaciones legibles por cualquiera con la clave pública. No se tocó —
activarla sin definir permisos bloquearía todos los accesos y rompería el flujo
de WhatsApp.

### Estado

Commit `fac6c5d` en `main`, desplegado y verificado.

**Pendiente**: rotar la `service_role` de Supabase; decidir qué hacer con
`whatsapp_chat_historial`; y, cuando se retome lo multi-restaurante, añadir una
columna de restaurante a la tabla `reservas` (hoy es de un solo local, así que
la app **no** puede leer Supabase en directo sin que todos vean lo mismo).

---

## Sesión 2026-08-03 · Una cuenta de Vapi por restaurante

El objetivo se concretó: cada restaurante tendrá **su propia cuenta de Vapi**
con su propio agente, no un agente dentro de una cuenta compartida. La
arquitectura ya lo soportaba (clave y agente por local, cifrados y separados),
pero faltaban piezas para poder usarla de verdad.

### Lo que faltaba y se añadió

- **Probar una clave sin guardarla.** Antes había que guardarla para saber si
  valía, pisando la anterior en cada intento. Ahora el panel la comprueba antes
  y, si es válida, **lista los agentes de esa cuenta** con un botón para
  vincular el correcto.
- **Poder fijar el `assistantId`.** Solo se establecía al crear un agente nuevo,
  así que un local que traía su cuenta con su agente ya hecho no tenía forma de
  apuntarlo. Ahora se puede, y **se valida contra la cuenta de la clave**:
  guardar un id de otra cuenta dejaría el local «configurado» pero mudo.
- **El respaldo a la clave central deja de ser silencioso.** Si la clave del
  local existía pero no se podía descifrar, se caía a la central — es decir,
  operaba contra otra cuenta de Vapi sin avisar. En un modelo de cuentas
  separadas eso es inaceptable: ahora falla en voz alta.

### El diagnóstico, que costó llegar

Una clave daba 401 y el mensaje de Vapi no aclaraba nada. El camino:

1. Primero se descartó que el fallo fuera nuestro: la clave enmascarada del
   panel sale de **descifrar** lo guardado, así que verla bien demuestra que el
   ciclo guardar→cifrar→descifrar funciona y que a Vapi le llega exactamente lo
   pegado. Además se limpia de espacios al guardar.
2. Se separó el test en dos pasos —listar agentes (prueba solo la clave) y
   luego buscar el concreto— porque un único 401 confundía «clave inválida» con
   «clave correcta de otra cuenta».
3. Se añadió la **forma** de la clave (longitud, si es UUID) sin exponerla:
   confirmó 36 caracteres y UUID válido.
4. Se sondearon varios recursos de la API con la misma clave.

**El dato decisivo**: Vapi responde `unauthorized` ante un UUID inventado, pero
`Invalid Key. Hot tip, you may be using the private key…` ante una clave que sí
reconoce. Son mensajes distintos, y esa diferencia dice si la clave existe pero
es del tipo equivocado, o si no es suya en absoluto.

**Error propio, anotado**: llegué a descartar esa hipótesis diciendo que el
aviso salía también sin mandar clave. Era falso — había mirado solo el código
401, sin leer el cuerpo de la respuesta. Leyéndolo, sí distingue.

### Verificado

La clave de la cuenta original **funciona**: el probador la acepta y lista sus
agentes para elegir. Eso valida todo el mecanismo de punta a punta. La clave de
la cuenta nueva sigue rechazada; el usuario ha pedido otra a Vapi.

### Estado

Commit `1a42868` en `main`, desplegado. También se aclaró en el panel que la
clave debe ser la **privada** (el campo no lo indicaba, y las dos claves de Vapi
son UUID indistinguibles a simple vista).

**Pendiente para la próxima sesión**:

- Probar la clave nueva de Vapi y vincular el agente de esa cuenta a El Sazón
  Venezolano.
- **Secreto de webhook por local**: hoy `VAPI_WEBHOOK_SECRET` es único y global.
  Con cuentas de Vapi distintas, cada restaurante necesita el suyo. Es el último
  hueco real del modelo multi-cuenta.
- Apuntar el agente a los webhooks de n8n (o a la app directamente, lo que
  antes exige añadir horarios de apertura a la app).
- Rotar la clave `service_role` de Supabase, aún expuesta en los workflows.

---

## Sesión 2026-07-31 · Enlace de los workflows de n8n con la app

Los 8 workflows de n8n que atendían las llamadas pasan a guardar en Airtable en
vez de en Supabase y Google Sheets. Se trabajó sobre copias (carpeta «prueba
Jhomar»); los originales siguen intactos y activos.

### La arquitectura no era la que esperábamos

No era solo Supabase: los datos estaban repartidos entre **Supabase** (reservas
y clientes), **Google Sheets** (los turnos y un espejo de las reservas) y n8n
para los WhatsApp. La hoja pertenece a otro restaurante, «El Rincón».

Y los workflows tenían lógica que la app **no** tenía:

| n8n hacía | La app |
|---|---|
| Resuelve «mañana», «el viernes», «próximo sábado» en código | Se lo pedía al modelo en el prompt |
| Dice la fecha en voz alta («domingo, veinte de septiembre…») | No lo hacía |
| Valida el horario de apertura | **No: habría reservado a las 5 de la mañana** |
| Grupos de más de 10 → pasa al equipo | No |
| Evita que el mismo cliente reserve dos veces el mismo día | No |
| Modificación atómica de una reserva | Decía «anula y vuelve a crear» |

Por eso los workflows **no se sustituyeron, se enlazaron**: n8n conserva esa
lógica y la app pasa a ser la base de datos. Lo que faltaba se implementó en la
app, donde vale para todos los canales y no solo para el de voz.

### Lo que se añadió a la app

- **Anti-duplicados** al crear una reserva. Se comprueba por teléfono + día +
  **turno**, no solo por día como hacía n8n: reservar comida y cena el mismo día
  es legítimo y bloquearlo sería peor que el problema que resuelve. Las reservas
  de plataformas externas se saltan la comprobación porque ya vienen
  deduplicadas por su propio id.
- **`modify_reservation`**, como modificación real y no como «anular y crear de
  nuevo»: si el alta fallara después de la baja, el cliente se quedaría sin
  reserva sin saberlo. La original solo se toca cuando ya hay mesa para los
  datos nuevos.
- **`find_reservation`**, que busca por código, por teléfono+fecha, o solo por
  teléfono (devolviendo todas las reservas futuras del cliente).
- `findAvailableTable` admite excluir una reserva del cálculo de ocupación: sin
  eso, cambiar solo el número de personas sin mover la hora fallaría siempre por
  chocar la reserva consigo misma.
- Comparación en tiempo constante del secreto compartido de Vapi/n8n.

### Dos fallos que ya venían de antes

- **Todas las ramas de error de `save_reservation` estaban rotas.** El nodo de
  respuesta leía siempre de `resultado_ok`, que solo se ejecuta cuando todo va
  bien. Faltan datos, fuera de horario, sin disponibilidad… ninguna llegaba a
  decirle nada al cliente: el agente recibía un fallo técnico. Corregido en las
  copias; **los originales siguen con ese fallo**.
- **El teléfono se enviaba a Twilio sin prefijo internacional**, lo que impide
  entregar el WhatsApp. Corregido en las tres notificaciones.

### Seguridad

Los workflows llevan la **clave `service_role` de Supabase escrita a mano** en
las cabeceras de varios nodos (en dos formatos distintos, uno por workflow).
Esa clave salta todas las reglas de seguridad de la base y queda en el historial
de versiones y en los logs. **Está pendiente de rotar por parte del usuario.**

### Verificado

Cadena completa contra los webhooks reales y el servidor desplegado: reservar →
buscar por teléfono sin dar fecha → cambiar a 5 personas (la app reasignó de
Terraza 3 a Mesa 6, más grande) → mover de fecha y hora (turno recalculado a
comida) → anular → comprobar que ya no aparece. Más las ramas de error:
duplicado, datos incompletos, fuera de horario y grupo grande.

En Airtable quedó todo: código, mesa, turno, origen y **las alergias extraídas
del texto libre** («Alergia al gluten» → etiqueta `Gluten`).

Sin regresiones: las pruebas de voz, duplicados, conector n8n y conectores
demo/TheFork siguen pasando.

**Un fallo propio, anotado por si vuelve**: dos pruebas dieron error por buscar
campos con el nombre equivocado (`codigo`/`turno` en vez de `code`/`shift`, y
`Codigo` en vez de `CodigoReserva`). El código estaba bien; el test, no.
También hubo un test cuya limpieza borraba con una clave vacía y fallaba en
silencio, dejando residuos que hacían fallar la ejecución siguiente.

### Estado

Commit `043925d` en `main`, desplegado y verificado. Los 8 workflows copiados
apuntan a la app y están publicados.

**Pendiente**: apuntar el asistente de Vapi a los webhooks de las copias (o a
nuestra URL directamente), y rotar la clave de Supabase.

---

## Sesión 2026-07-30 (tarde) · Conexión del agente de voz y despliegue

Se registró el agente de Vapi que hoy funciona con n8n y se desplegó todo el
trabajo del esquema de n8n a producción.

### El agente quedó vinculado a su restaurante

El `assistantId` de Vapi se guardó en la ficha de **El Sazón Venezolano**, que
es lo que permite al backend saber a qué restaurante pertenece cada llamada.
Basta con ese dato: el `phoneNumberId` es solo un respaldo por si el asistente
no viniera identificado.

**Aclaración sobre lo que se recibió**: lo que llegó etiquetado como «Phone
number ID» era en realidad el número de teléfono (+34 910 00 00 00), no el
identificador interno de Vapi, que es un UUID. El número se guardó como
teléfono de contacto y la vinculación se hizo por `assistantId`, así que no
bloqueó nada.

### Verificado contra producción

Diez comprobaciones simulando llamadas reales de Vapi (formato
`server-tool-calls`) **contra el servidor desplegado**, no solo en local:

- El `assistantId` resuelve al restaurante correcto y devuelve su
  disponibilidad real.
- Un `assistantId` desconocido **no cae en otro restaurante**: responde
  `restaurante_no_identificado` en vez de escribir donde no debe.
- Una reserva creada por voz sale con su mesa, su turno (`cena`), su código
  (`RES-061704-861`) y las alergias sacadas del texto libre («Alergia al
  gluten» → `Gluten`).
- La ficha del cliente se guarda en la base del Sazón; Gourmeats queda intacto.
- La memoria del cliente se recupera en la llamada siguiente.
- La carta consultada es la suya, y la cancelación por voz funciona.

Sin regresiones: las pruebas de TheFork, del conector demo y del conector n8n
siguen pasando.

### Un fallo que era mío, no del código

Las dos primeras comprobaciones de código y turno dieron error. No era el
sistema: mi prueba buscaba las propiedades `codigo` y `turno`, cuando la
respuesta las expone como `code` y `shift`. Los datos sí se estaban guardando
correctamente en Airtable. Queda anotado porque es justo el tipo de «fallo»
que puede llevar a tocar código que funciona.

### Estado

Commit `3827964` en `main`, **desplegado y verificado en producción**. Con esto
el backend está listo para recibir llamadas de Vapi.

**Pendiente para completar la integración**: apuntar el asistente de Vapi a
nuestra URL de herramientas (lo hace el usuario desde el panel de Vapi, o
nosotros si pega su API key en la pestaña Configuración).

---

## Sesión 2026-07-30 · Adaptación del esquema de n8n (preparar la entrada de Vapi)

Se recibieron las tres tablas que el flujo de n8n usaba en Supabase
(`reservas`, `clientes`, `historial_reservas`) para adaptarlas y poder conectar
Vapi contra nuestro sistema sin perder nada por el camino.

### Lo que el análisis de esos datos reveló

**Un cliente partido en dos.** El mismo número aparecía como `+34600111222` y
como `600111222`, y como la ficha se busca por teléfono, cada forma creaba un
cliente distinto. Resultado: visitas y **alérgenos conocidos divididos entre dos
fichas**, que es justo lo que la memoria de clientes debe evitar. Ahora la
búsqueda compara por los 9 últimos dígitos y los reconoce como la misma persona.

**Alergias encerradas en texto libre.** "Alergia al marisco y al pescado" no se
puede filtrar ni avisar a cocina. Se traducen a los 14 alérgenos oficiales, con
dos reglas: la nota original nunca se sustituye, y ante la duda se marca de más
("marisco" coloquial → crustáceos *y* moluscos). Lo que no se entiende se
reporta en vez de darse por leído — en los datos había un "Alergia al boco" que
ahora sale como aviso a revisar.

**Números imposibles.** `6871134476` (un dígito de más) y `542389123` (empieza
por 5, que no existe en España). Se marcan para revisión **sin corregirlos a
ciegas**: un número mal "arreglado" es peor que uno sin tocar.

### Campos que faltaban y se añadieron

| Concepto | Por qué importa |
|---|---|
| `CodigoReserva` | `RES-123456-789`: un id interno de Airtable no se puede dictar por teléfono; este sí |
| `Turno` | comida/cena, derivado de la hora (no se pide, para que no contradiga a su propia hora) |
| `LopdAcepta` | consentimiento de datos, obligatorio en España |
| `IdiomaPreferido` | el agente puede saludar en el idioma de la última visita |
| Tabla `Historial` | traza de cambios para resolver reclamaciones |

El historial guarda además un **resumen legible** (`personas: 6 -> 3`), no solo
dos JSON que haya que comparar a ojo como hacía n8n.

### Conector n8n

Acepta el objeto tal cual se insertaba en Supabase, con sus nombres de columna,
para que en n8n solo haya que cambiar un nodo. Tolera nombres alternativos
porque fallar por una "s" de más obligaría a depurar dentro de n8n a ciegas.

**Decisión de diseño**: `Origen` guarda el canal real (`voz`, `whatsapp`), no
"n8n" — a la sala le importa si el cliente llamó o escribió, no la fontanería.
Eso obligó a cambiar la deduplicación, que antes casaba `(Origen, ExternalId)`
y ahora usa solo `ExternalId`; de lo contrario una reserva de voz llegada por
n8n no se encontraría al reenviarla y se duplicaría.

### Datos históricos importados

Las 17 reservas, 8 clientes y 24 entradas de historial están ya en El Sazón
Venezolano, con teléfonos normalizados, alérgenos estructurados y mesa asignada
a las que siguen en pie. El script es idempotente.

**Dos fallos propios corregidos durante la verificación:**
- La fusión de fichas duplicadas elegía "el nombre más largo" y se quedaba con
  *"Prueba Fixed Mode"* en vez de *"Antony Bracamonte"*. Ahora gana la ficha más
  reciente, que es la última vez que esa persona dijo cómo se llama.
- Clientes e historial se duplicaban al reejecutar. Las fichas sin teléfono ya
  no se importan (no se pueden buscar nunca, solo serían basura) y el historial
  se deduplica por instante + reserva + acción.

### Guion de voz actualizado

María ahora pide el consentimiento de datos, dicta el código de reserva al
confirmar y lo pide primero al cancelar.

### Verificado

Los 10 bloques del circuito completo contra el servidor: datos importados
visibles en el panel, alta desde el formato exacto de Supabase, teléfono en otro
formato reconocido como el mismo cliente, reenvío sin duplicar, cancelación,
secreto incorrecto rechazado y traza sin ruido. Comprobado también en pantalla.

Sin regresiones: las 26 pruebas de TheFork y el circuito del conector demo
siguen pasando.

### Estado

Commit `13a4914` en la rama `dev/integracion-n8n-vapi`. **No desplegado**: los
campos nuevos ya existen en las bases de Airtable (son inofensivos para el
código en producción, que simplemente los ignora), pero el código que los usa
espera a que Vapi esté probado.

**Pendiente**: el Assistant ID y el Phone Number ID de Vapi, que aporta el
usuario; la API key va directamente en la pestaña Configuración, nunca por chat.

---

## Sesión 2026-07-27 (noche) · Despliegue de las integraciones

La rama `dev/integraciones-terceros` se fusionó en `main` y se desplegó. Antes
de subir se comprobó que ningún secreto entrara en el diff.

**Verificado en producción, no solo en local:**

- Lo que ya funcionaba sigue igual: login de los dos restaurantes, 15 mesas y
  38 platos de Gourmeats, y sus 8 reservas ahora con su origen marcado.
- El arreglo del escapado: un email con apóstrofo devuelve `401` en vez del
  `500` que daba antes.
- La capa nueva: el webhook existe y exige autenticación (`401` sin secreto),
  un restaurante inexistente da `404`, y la pestaña Configuración ya ofrece las
  dos plataformas.
- **Prueba real de punta a punta**: se activó el conector demo desde la API,
  se envió una reserva por el webhook público y apareció en el panel con su
  mesa asignada y su etiqueta de origen. Datos de prueba borrados después.

**Detalle a recordar**: Railway compila el panel por su cuenta, así que el
identificador del archivo generado NO coincide con el del build local. Para
saber si un despliegue ya está vivo hay que mirar el comportamiento (por
ejemplo, que una ruta nueva deje de dar 404), no comparar ese identificador.

**Estado**: el conector demo queda activo en el restaurante de pruebas, listo
para enganchar el flujo de n8n.

---

## Sesión 2026-07-27 (tarde) · Revisión de código

**Qué se hizo**: repaso del código de las integraciones con ojos frescos, antes
de darlo por bueno.

### Fallo grave encontrado y corregido: el escapado de Airtable no funcionaba

Al probar el escapado de comillas descubrí que **la forma que usábamos era
inválida**: Airtable no admite `\'` dentro de una cadena entre comillas simples.
Cualquier valor con un apóstrofo rompía la consulta entera con un error 422.

Consecuencias reales que tenía:

- Una reserva de TheFork con un id que contuviera `'` habría hecho fallar la
  deduplicación → error 500 → TheFork reintentando en bucle.
- Un cliente llamado *O'Brien* rompía la búsqueda de su ficha.
- Un email con apóstrofo rompía el login (fallaba cerrado, sin filtrar datos,
  pero devolvía 500 en vez de 401).

El fallo **no era solo del código nuevo**: estaba también en el login por email,
en la búsqueda de clientes por teléfono, en la cancelación de reservas y en el
filtro por fecha del panel — algunos sin ningún escapado.

**Corrección**: función `quote()` en `airtableClient.js` que entrecomilla con
comillas dobles y escapa correctamente, aplicada en los cinco sitios. Verificado
creando registros con ids conflictivos (`O'Brien-123`, comillas dobles, barras
invertidas) y comprobando que se encuentran exactamente. Añadido al test
permanente para que no vuelva.

### Otros tres arreglos

- **Comparación de secretos en tiempo constante** también en el conector demo
  (antes usaba `===`, que se detiene en el primer carácter distinto y permitiría
  deducir el secreto midiendo tiempos). Ahora hay un `safeCompare` compartido.
- **La sincronización encadenada ya no puede tumbar los recordatorios**: si
  falla, se reporta dentro de la respuesta en vez de devolver un 500 que haría
  parecer que los recordatorios tampoco se enviaron.
- **El cursor de sincronización solo se escribe si hubo algo que sincronizar**:
  antes tiraba la caché del registro cada 15 minutos sin motivo.

**Verificado**: sintaxis de todo el backend, los 26 casos del parser de TheFork,
y el circuito end-to-end completo del conector demo otra vez tras los cambios.

---

## Sesión 2026-07-27 (mañana) · Integraciones con plataformas de reservas

**Objetivo**: que las reservas hechas en TheFork y similares aparezcan solas en
el panel. Trabajo en la rama `dev/integraciones-terceros`, sin desplegar.

### Antes: copia de seguridad

Se creó un punto de retorno antes de empezar: etiqueta
`stable-2026-07-27-multitenant` en GitHub, rama de trabajo separada, y una copia
física de la carpeta (`… - BACKUP 2026-07-27 (estable)`).

### Lo que se construyó

- **Capa de conectores** (`src/services/connectors/`): cada plataforma es un
  adaptador pequeño; el pipeline común hace el trabajo de verdad — deduplicar
  por id externo, asignar mesa con la misma lógica que el agente de voz,
  registrar al cliente y manejar cancelaciones.
- **Decisión de diseño**: si no hay mesa libre, la reserva **entra igualmente
  sin asignar** en vez de rechazarse. La plataforma ya se la vendió al cliente;
  rechazarla dejaría a alguien plantado en la puerta.
- **Adaptador de TheFork**, contra la forma real de su POS-API (verificada en su
  documentación pública): ellos nos llaman a la URL que registremos como
  `receiptOpeningUrl`, con `Authorization: Bearer`, y esperan un **204 sin
  cuerpo**. Traslada las alergias del cliente a las notas de la reserva, así el
  protocolo de alérgenos funciona igual venga de donde venga la reserva.
- **Adaptador demo**, para poder probar todo el circuito sin depender de nadie.
- **Webhook público** `POST /integrations/:provider/webhook/:slug` — el
  restaurante se identifica por la URL, nunca por el contenido del mensaje.
- **Endpoint de sondeo** para plataformas sin webhook, encadenable al escenario
  de recordatorios de Make con `?with_sync=1` (el plan gratuito solo permite dos
  escenarios).
- **Tarjeta «Plataformas de reservas»** en Configuración: elegir plataforma,
  copiar la dirección y el token, regenerar el token, desconectar.
- **Origen visible**: cada reserva ahora sabe de dónde vino (panel, voz,
  WhatsApp, TheFork…) y se muestra como etiqueta en el calendario.

### Verificado

- 22 casos del parser de TheFork contra el payload de ejemplo de su
  documentación — sin necesitar cuenta de partner.
- Circuito completo con el conector demo: alta, reenvío del mismo aviso (no
  duplica), cancelación, secreto incorrecto, plataforma equivocada, restaurante
  sin integración, reserva de 99 personas sin mesa disponible, y aislamiento
  frente al otro restaurante.
- Comprobado en pantalla: las reservas aparecen con su etiqueta de origen.

### Pendiente

- Conseguir la cuenta de partner de TheFork (tarea del usuario).
- Con ella: confirmar los valores reales de `reservationStatus` y si existen
  flujos separados de actualización/cancelación (esas páginas de la
  documentación dieron 403).
- Fuera de alcance por ahora: publicar disponibilidad *hacia* la plataforma.

---

## Sesión 2026-07-26 · Multi-restaurante, tutorial y arreglo del alta

### Sistema multi-restaurante con login

Se pasó de un solo restaurante a varios, cada uno con su acceso y sus datos.

- **Arquitectura elegida**: una base de Airtable por restaurante, más una base
  central `Registro`. Se descartó la alternativa (una sola base con un campo
  «restaurante» en cada tabla) porque bastaría olvidar un filtro una vez para
  que un local viera datos de otro.
- **Login** con email y contraseña (cifrada con bcrypt), sesión de 7 días.
- **Pestaña Configuración**: cada local conecta su propio Vapi y su propio
  WhatsApp; las credenciales se guardan cifradas y nunca se devuelven al
  navegador.
- **Los canales sin sesión** resuelven el restaurante a su manera: la voz por el
  agente que atendió, WhatsApp por el número que recibió el mensaje.
- **Script de alta** de restaurantes: crea la base, siembra 15 mesas y la carta,
  y genera el usuario administrador.

**Verificado**: login correcto e incorrecto, aislamiento entre dos restaurantes,
intento de acceder a datos ajenos por URL, formulario y token manipulado — todos
bloqueados. Secretos comprobados como ilegibles en Airtable.

### Fallo encontrado: el alta creaba restaurantes rotos

Al probar el Demo Bistro, guardar una reserva fallaba. Causa: **el script de
alta olvidaba crear el campo que enlaza cada reserva con su mesa**. Un campo de
enlace necesita el identificador de la tabla destino, que Airtable solo asigna
*después* de crear la base, así que no podía ir en la creación inicial. Se
arregló en el script (segundo paso) y en la base ya creada.

### Tutorial para principiantes

Documento paso a paso para dar de alta restaurantes sin saber programar, y
versión visual en HTML.

---

## Sesión 2026-07-21 · Aislamiento entre restaurantes y despliegue

- Se completó la puesta en producción del sistema multi-restaurante.
- **Corrección**: tocar un registro de otro restaurante devolvía `500` en vez de
  `404`. Estaba bloqueado igualmente, pero el código de estado engañaba. Airtable
  responde `403 INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND` sin distinguir «no
  existe» de «no es tuyo» — que es justo lo que interesa.
- **Incidencia externa**: la base original de Airtable empezó a devolver error
  503 en todas sus tablas y tampoco cargaba en la web de Airtable. El usuario la
  duplicó y el sistema se apuntó a la copia (`appXXXXXXXXXXXXXX`), con los datos
  íntegros.

---

## Sesión 2026-07-12 · Panel de staff, carta editable y simulador real

### El panel entra en el sistema

La aplicación «DineControl AI» (antes un repositorio aparte) pasó a vivir dentro
del proyecto y a servirse desde el mismo servidor. Airtable se convirtió en la
única base de datos: el panel dejó de guardar mesas y reservas en el navegador.

El editor del plano persiste de verdad: mover una mesa la guarda (con retardo,
para no escribir en cada píxel del arrastre), y crear o borrar una mesa afecta a
la base.

### Carta editable

La carta pasó de estar escrita en el código a vivir en Airtable, editable desde
el panel. Lo que cambia el equipo, María lo dice por teléfono en menos de un
minuto. Se descubrió que el panel mostraba 10 platos de ejemplo que no tenían
nada que ver con la carta real del restaurante.

### El simulador de llamadas deja de ser un decorado

Antes simulaba una conversación con datos inventados. Ahora **la recepcionista
del simulador es el agente real**: mismas instrucciones, mismas herramientas, y
la reserva se crea de verdad en Airtable. Es una llamada auténtica, pero escrita.

### Auditoría: 8 fallos corregidos

El más grave: la función que libera mesas por retraso **cancelaba en la base de
datos todas las reservas pasadas del día** al abrir el panel por la tarde. Se
acotó a la ventana real de un cliente que no se presenta (entre 15 minutos y 2
horas de retraso).

Otros: notificaciones que podían duplicarse, botón de editar que no respondía en
reservas sin mesa, reservas canceladas que se mostraban como confirmadas, y un
refresco que podía pisarse a sí mismo con la red lenta.

### Plano adaptado a móvil

Las mesas se solapaban en pantallas estrechas. Ahora el plano mantiene sus
proporciones y se desplaza, con un control de zoom del 70 % al 200 %.

---

## Sesión 2026-07-09 · Carta real, flujos idempotentes y prompts

- **Carta real cargada** desde el enlace del restaurante, con los 14 alérgenos
  obligatorios asignados plato a plato (como ejemplo razonado: el restaurante
  debe validarlos).
- **Recordatorios y reseñas idempotentes**: Make dispara cada 15 minutos y nada
  marcaba lo ya enviado — un cliente habría recibido decenas de mensajes al día.
  Se añadieron marcas en la base de datos.
- **Ventanas de recordatorio sin solape**: una reserva a 30 minutos vista recibía
  también el mensaje de «tu reserva de mañana».
- **Las visitas se cuentan al completarse**, no en cada mensaje de WhatsApp (el
  contador se inflaba).
- **Prompts reescritos**: fecha y hora actuales inyectadas (el agente no sabía
  qué día era), confirmación de datos en voz alta antes de reservar, protocolo
  estricto de alérgenos y estilo específico por canal. Turnos de conversación
  afinados para que la voz suene natural.

---

## Sesión 2026-07-08 · Construcción inicial

Punto de partida: un documento de especificación sin código.

- **Backend** en Express compartido por los dos canales (voz y WhatsApp), con
  las mismas 6 herramientas y un único despachador, para que el comportamiento
  sea idéntico venga la reserva de donde venga.
- **Airtable como base de datos real** en lugar de los sistemas de reservas
  comerciales que se habían planteado, sirviendo a la vez de interfaz para el
  equipo.
- **Agente de voz creado** en Vapi con su número de teléfono, probado con una
  llamada real.
- **Automatizaciones** en Make como simple reloj: toda la lógica vive en el
  backend, Make solo dispara la llamada por horario.
- **Fallo encontrado**: la información del cliente no se guardaba al reservar.
  Se corrigió para que toda reserva registre también al cliente.

### Decisiones que siguen vigentes

- Los secretos nunca se escriben en el chat ni en el repositorio.
- El horario de las reservas se guarda como texto `YYYY-MM-DD HH:mm` para evitar
  líos de zona horaria; el orden alfabético coincide con el cronológico.
- El plan gratuito de Make solo permite dos escenarios, así que los
  recordatorios de 24 h y 1 h van fusionados en uno.
