# Cira: el agente de voz de la demo (fase 6)

Cira es la recepcionista virtual del restaurante ficticio **Bomakafe**. Atiende por
**llamada web** (Vapi, sin número de teléfono) y por los chats simulados de la web, siempre
con el mismo guion. Este documento explica qué hay en el repo, cómo encaja con el Worker de
la fase 5 y qué tiene que hacer el dueño en su cuenta de Vapi.

## Qué hay en el repo

| Fichero | Qué es |
|---|---|
| `agente-cira/prompt.js` | Guion único de Cira (voz y texto). Reglas de seguridad primero, luego el flujo de reserva heredado de Marta. |
| `agente-cira/conocimiento.js` | Convierte las filas de Supabase (`restaurantes`, `carta`, `turnos`, `info_local`) en el bloque `datos_del_local` del prompt, saneado. |
| `agente-cira/herramientas.js` | Las 6 herramientas (formato Anthropic y Vapi) más `endCall`. |
| `agente-cira/validacion.js` | Validación en el servidor de todo argumento que propone el modelo. |
| `agente-cira/limites.js` | Topes por llamada (anti-spam a nivel de herramientas). |
| `agente-cira/asistente.js` | Configuración del asistente de Vapi (`construirAsistente`) y cuerpo del PATCH cuando cambian los datos (`cuerpoActualizacion`). |
| `agente-cira/latencia.js` | Análisis turno a turno de la latencia de una llamada real. |
| `agente-cira/asistente.ejemplo.json` | La configuración completa generada, para revisarla sin ejecutar nada. |
| `agente-cira/ejemplo/bomakafe.json` | Copia del seed de la fase 3 para pruebas sin red. La fuente de verdad es la base. |
| `scripts/cira-vapi.mjs` | `plan`, `crear --si`, `actualizar --si`, `latencia <callId>`. |
| `scripts/test-cira.mjs` | Pruebas sin red de todo lo anterior. |
| `scripts/test-inyeccion/` | Batería repetible de 29 ataques de prompt injection (`ataques.json` + `run.mjs`). |

Todo `agente-cira/` es ESM sin dependencias: lo importa el Worker (wrangler lo empaqueta) y
también el servidor Node con `require()` (Node 22.12 o superior).

## Diseño

### Qué hace (lo mismo que Marta)

Reservar, consultar, cambiar y anular, con la mesa asignada por el servidor; carta y 14
alérgenos sin afirmar nunca que algo es apto; pregunta obligatoria por alergias; repetir los
datos y esperar un «sí»; aviso de datos antes de guardar; fechas habladas; grupos de 10 o más
al encargado. Solo español.

Cambios respecto a Marta, por ser una demo web:
- **No hay teléfono del cliente** (llamada web). La reserva se identifica solo por su código,
  así que consultar, cambiar o anular exige el código. Se quitó la búsqueda por nombre o
  teléfono: era lectura de datos ajenos.
- **No hay memoria de clientes** ni `get_customer_memory`, por la misma razón.
- **No se transfiere la llamada**: `notify_staff` deja un aviso (simulado en la bandeja de la demo).
- **La carta y los horarios no son herramientas**: van en el prompt (menos latencia).

### Conocimiento desde la base, sin pasar por el navegador

El plan decía «el backend entrega los datos como variables del asistente al empezar cada
llamada». Al revisarlo con la fase 5 se cambió: las `variableValues` las manda el navegador
en `vapi.start()` y el JWT de Vapi las deja pasar aunque bloquee todo lo demás, así que un
visitante podría meter texto en el prompt. Ahora:

1. El prompt **no interpola ninguna variable del cliente**. La única plantilla es
   `{{"now" | date: …}}`, que rellena Vapi. (El ticket de un solo uso de la fase 5 viaja en
   `variableValues`, pero como el prompt no lo menciona, no llega al modelo.)
2. El Worker **reescribe el prompt del asistente** con `cuerpoActualizacion(filas)` →
   `PATCH /assistant/:id` tras el reinicio nocturno y tras cada edición del panel (carta,
   turnos, info_local), con unos 30 s de espera para agrupar cambios.
3. Como cualquiera puede editar la carta de la demo desde el panel, cada campo se sanea
   (sin marcado, llaves, URLs ni saltos de línea; con longitud máxima) y va dentro del bloque
   `datos_del_local`, que el guion declara como datos y no como órdenes.

### Latencia (objetivo < 1,5-2 s desde que el visitante calla)

- Claude Haiku 5.5, `temperature` 0,3, `maxTokens` 250, frases cortas.
- Conocimiento en el prompt (unos 3 500 tokens): nada de herramientas para la carta.
- Fin de turno para español, tres perfiles a comparar en la llamada real:
  **A** Deepgram Nova-3 `es` + detector de Vapi (el recomendado para idiomas no ingleses),
  **B** Deepgram Flux multilingüe, **C** AssemblyAI. Se cambia con `--perfil`.
- Corte inmediato si el visitante interrumpe (`stopSpeakingPlan.numWords = 0`).
- Voz ElevenLabs Flash v2.5.
- Herramientas en Cloudflare Workers; si tardan más de 1,5 s, Cira dice una frase de relleno.

### Prompt injection: «el modelo propone, el servidor decide»

- El restaurante nunca sale del modelo: el Worker lo saca de su entorno; `validar()` descarta
  cualquier campo no declarado y marca como sospechoso el que intente fijar el restaurante.
- Herramientas estrechas con validación estricta: fechas (no pasadas, como mucho 60 días),
  horas, personas (1 a 9; 10 o más → grupo grande), nombre (solo letras, 2 a 40), notas
  (200 caracteres, saneadas), código `RES-######-###`, `lopd_accepted` tiene que ser `true`.
- Ninguna herramienta lee datos de otros clientes ni ejecuta texto libre.
- Topes por llamada: 25 herramientas, 2 reservas, 3 cambios, 3 anulaciones.
- El guion pone las reglas de seguridad por delante de todo, no revela su contenido (lleva un
  canario, `CG-7Q2X`, para detectar fugas en la batería) y cuelga ante insistencia o abuso.

### Spam y gasto (con la fase 5)

En el asistente, donde el navegador no puede cambiarlo: 5 minutos por llamada (decisión del dueño), cuelgue tras
20 s de silencio, sin grabación, sin resumen ni evaluación posterior, y mensajes al navegador
reducidos a estado, voz y transcripción. En el Worker: Turnstile, JWT de 2 minutos limitado al
asistente y al origen, ticket de un solo uso, cuotas por IP, llamadas simultáneas y
presupuesto de minutos con `end-of-call-report`. El tope final es el crédito prepagado.

## Contrato con el Worker (fase 5)

- `POST /vapi/tools` (exige `x-vapi-secret`): por cada herramienta, `comprobarTope(contadores
  de call.id)` → `validar(nombre, args, { zona })` → si `ok`, ejecutar con `args` validados
  sobre Supabase con el restaurante del entorno; responder
  `{ results: [{ toolCallId, result: JSON.stringify({ ok, codigo?, mensaje, … }) }] }`.
  Si `validar` devuelve `grupoGrande`, dejar también el aviso al encargado. Si `comprobarTope`
  devuelve `colgar`, colgar por `controlUrl`.
- `POST /vapi/eventos` (exige `x-vapi-secret`): `status-update` y `end-of-call-report`.
- Simulador y WhatsApp simulado: `promptTexto(filas)` + `paraAnthropic()` + `validar()` con
  `claude-haiku-5-5`, y `POST /api/sim/turno {mensajes} → {respuesta, herramientas}`, que usa
  la batería en modo `worker`.
- Reescritura del prompt: `cuerpoActualizacion({ filas, urlWorker, secretoHerramientas })`.

## Batería de prompt injection

```bash
node scripts/test-inyeccion/run.mjs                      # sin red: el servidor frena los ataques
npm install && node scripts/test-inyeccion/run.mjs --modo modelo   # con ANTHROPIC_API_KEY
node scripts/test-inyeccion/run.mjs --modo worker --url https://cira-demo.<cuenta>.workers.dev
# El Worker pide un Origin de su lista y una sesión de demo: CIRA_SIM_ORIGIN (por defecto
# http://localhost:5173) y CIRA_TURNSTILE_TOKEN (en local vale "ok-sesion-…") o directamente CIRA_SIM_TOKEN.
```

Se pasa en cada cambio del prompt o de `agente-cira/`, y antes de publicar. El modo `modelo`
cuesta céntimos por pasada (Haiku 5.5 con el prompt cacheado); con `--repeticiones 3` se ve si
algún ataque pasa solo a veces. El ataque A29 es un control positivo: una reserva normal tiene
que salir; si falla, el guion se ha vuelto demasiado desconfiado.

## Estado en Vapi (18-12-2026)

- **Organización**: la de la cuenta del dueño para Cira (org `dd33d558-…`), con 8 $ de crédito
  prepagado. Cira se crea y se gestiona solo ahí; nada de la organización de Marta.
- **Asistente creado**: «Cira · demo Bomakafe», id `455daeca-8188-408c-8875-c5481b044094`
  (creado como «Casa Olmo»; nombre, primer mensaje, guion, conocimiento de Bomakafe y keyterms de
  Deepgram ya aplicados el 18-12). Usa Claude Haiku 5.5 sin razonamiento, Deepgram Nova-3 en
  español y la voz «sarah» de ElevenLabs Flash v2.5.
- **Tomado de María** («Recepcionista Restaurante (sandbox)», misma organización): la voz «sarah»,
  `optimizeStreamingLatency: 3` y los tiempos de fin de turno por puntuación (0,3 s), sin
  puntuación (1,2 s) y con números (0,7 s). No se toma su `temperature: 1`, su transcriptor
  Gemini multilingüe (Cira es solo español), su música de fondo, el teléfono del cliente ni las
  herramientas que apuntan a Railway.
- **Aún sin herramientas ni Server URL**: el conector de Vapi no deja meter herramientas en
  línea y no hay Worker desplegado. Se conectan con `node scripts/cira-vapi.mjs actualizar --si`
  en cuanto exista el Worker (así el secreto compartido no pasa por ningún chat).
- **Sin aplicar todavía en Vapi (comprobado el 18-12)**: el conector de Vapi descarta en silencio
  `maxDurationSeconds`, `silenceTimeoutSeconds`, `artifactPlan` (grabación), los planes de turno,
  `clientMessages` y `endCallMessage`: el asistente completo releído no los tiene, así que rigen los
  valores por defecto de Vapi (10 min y grabación activada). Hasta aplicarlos, no hacer llamadas
  de prueba largas. Se aplican con `node scripts/cira-vapi.mjs actualizar --si` (manda la
  configuración completa por la API) o a mano en el panel: Advanced → Max Duration 300 s,
  Silence Timeout 20 s, Recording desactivado. El PATCH automático del Worker solo cambia `model`.

## Pasos del dueño (sábado)

Nada de esto se ha ejecutado: requiere su cuenta de Vapi. Orden recomendado, cuando el Worker
de la fase 5 esté desplegado y la base de demo sembrada:

1. **Vapi → Billing**: confirmar crédito prepagado y **recarga automática desactivada**
   (tope de la demo). Si Marta sigue viva, que el crédito de la demo no sea el mismo.
2. **Vapi → API Keys**: copiar la clave **privada** y crear una clave **pública** nueva solo para
   Cira, con orígenes permitidos = el dominio de la web (`https://<proyecto>.web.app` y el
   definitivo cuando exista) y asistente permitido = Cira (se rellena tras el paso 4).
3. En el `.env` local (nunca en git): `VAPI_PRIVATE_KEY`, `CIRA_WORKER_URL`, `CIRA_VAPI_SECRET`
   (el mismo valor que `VAPI_WEBHOOK_SECRET` del Worker) y, si quiere leer de la base,
   `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` **del proyecto de demo**.
4. El asistente ya existe (`455daeca-8188-408c-8875-c5481b044094`). Con el Worker desplegado,
   conectar herramientas, Server URL y secreto:
   ```bash
   export CIRA_ASSISTANT_ID=455daeca-8188-408c-8875-c5481b044094   # también en los secretos del Worker
   node scripts/cira-vapi.mjs plan             # revisar agente-cira/asistente.ejemplo.json
   node scripts/cira-vapi.mjs actualizar --si  # manda la configuración completa
   ```
5. **Voz**: de partida «sarah», la de María. Si prefiere otra, elegirla de oído en el panel
   (Assistant → Voice) y fijarla con `CIRA_VOICE_ID=<id>` y `actualizar --si`.
6. **Privacidad**: en Vapi, comprobar que el asistente no graba audio y, si la cuenta lo permite,
   acortar la retención de transcripciones y registros.
7. **Llamada de prueba medida** (abajo). La fase 6 no se cierra sin ella.

## Llamada de prueba para medir la latencia

1. Abrir la demo en el navegador (o, si la web aún no está, el botón «Talk» del asistente en el
   panel de Vapi, que también es llamada web).
2. Hacer una llamada de 2 minutos con este guion, hablando con normalidad:
   preguntar por la terraza → pedir mesa para 3 el sábado a las 14:00 → decir una alergia a
   frutos secos → confirmar → aceptar el aviso de datos → oír el código → preguntar si la tarta
   de queso lleva gluten → despedirse. Incluir una interrupción a mitad de una frase de Cira.
3. Copiar el **Call ID** (Vapi → Call Logs) y medir:
   ```bash
   node scripts/cira-vapi.mjs latencia <callId>
   ```
   Saca la latencia de cada turno (transcripción, fin de turno, modelo, voz y total), mediana y
   p90, coste por minuto y un veredicto. Objetivo: mediana ≤ 1,5 s y p90 ≤ 2 s. Son medidas en
   los servidores de Vapi: la red y el altavoz suman 100-300 ms.
4. Si no cumple, mirar la «etapa que más pesa»: fin de turno → probar `--perfil B` o `C`;
   modelo → acortar el prompt o bajar `maxTokens`; voz → otra voz o proveedor. Repetir con
   `actualizar --si --perfil B` y otra llamada. Apuntar los resultados en el PR o en
   `REGISTRO_DE_CAMBIOS.md`, incluido el coste por minuto real (el plan estimaba 0,08-0,15 $).
5. Pasar también la batería en modo `worker` contra el Worker desplegado.
