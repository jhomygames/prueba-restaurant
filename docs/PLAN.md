# Cira · Plan vigente

*Aprobado por el dueño el 17-12-2026. Sustituye a cualquier plan anterior del repo
(`docs/historico/PLAN_SUPABASE_PRINCIPAL.md` y `docs/historico/PLAN_AGENDA_Y_HORARIOS.md` son históricos). Nace de la
auditoría de diciembre de 2026 y del plan final acordado, ajustado con una precisión del
dueño: la demo vive en su web actual, que está en **Firebase Hosting**.*

## La decisión

**Cira deja de ser una aplicación en producción y pasa a ser una demo viva dentro de la web
actual del dueño** (Power Marketing Productions, hoy en Firebase Hosting). Cualquier visitante
habla por voz desde el navegador con **Cira**, la recepcionista de un **restaurante ficticio**
(carta, alérgenos, horarios e información inventados, sin ningún dato del Rincón), y ve cómo su
reserva aparece en el plano del panel. El cerebro es real (Claude con las mismas reglas que
Marta); los canales son baratos (llamada web en lugar de teléfono, WhatsApp simulado en
pantalla). La infraestructura cuesta **0 $ fijos** y el gasto variable tiene un **tope duro de
10 $ al mes**. Railway y Twilio salen del proyecto y la producción del Rincón Venezolano se apaga
con orden (fase 2), después de archivarla, y **solo con el sí expreso del dueño para ese paso**.

## Arquitectura de la demo

```
Visitante (navegador, en la web del dueño: <dominio>/cira)
   │
   ├─ Panel de Cira (web estática en /cira) ───────── Firebase Hosting (sitio actual) · 0 $
   │
   ├─ Turnstile (anti-bots) ───────────────────────── Cloudflare · 0 $
   │
   ├─ Backend de demo (API del panel, tokens de voz, ─ Cloudflare Workers Free · 0 $
   │   herramientas de Cira, simulador de texto,      (otro origen: CORS con lista cerrada)
   │   cuotas, reinicio nocturno de datos)
   │        └──────────────► Supabase Free (proyecto solo de demo) · 0 $
   │
   ├─ Llamada de voz en vivo ──► Vapi (asistente «Cira», Claude Haiku 5.5) ─► herramientas en el Worker
   │                              crédito prepagado, sin recarga · ≤ 9 $/mes
   │
   ├─ WhatsApp simulado y simulador de llamada (texto) ─► Claude Haiku 5.5 vía Worker · ≤ 1 $/mes
   │
   └─ Vídeo de respaldo (60-90 s) ─► YouTube sin listar o Cloudflare R2 · 0 $ (fuera de Firebase)
```

| Pieza | En la demo | Dónde |
|---|---|---|
| Agente (reservas, carta, 14 alérgenos, horarios, info del local) | **Real** | Claude Haiku 5.5, vía Vapi (voz) y vía Worker (texto) |
| Disponibilidad, crear, modificar y anular reservas | **Real**, sobre datos ficticios | Worker → Supabase de demo |
| Plano, agenda, carta y configuración | **Real**, sobre datos ficticios que se reinician cada noche | Firebase Hosting + Worker |
| Voz | **Real**, por el micrófono del navegador. Sin número de teléfono | Vapi Web SDK |
| WhatsApp | **Simulado**: chat con aspecto de WhatsApp en la web, con el agente real detrás | Firebase Hosting + Worker |
| Avisos al cliente (confirmación, recordatorios 24 h / 1 h, reseña) | **Simulados**: bandeja «mensajes que se habrían enviado» | Supabase de demo |
| Paso a una persona (grupos de 10 o más) | **Simulado**: Cira lo anuncia y queda un aviso para el encargado | Worker |
| Red de seguridad | Si se agota el crédito del mes, la página muestra el **vídeo grabado** en lugar de la llamada | Firebase Hosting |

## Firebase Hosting: qué cambia y qué no

**Conclusión: el front se queda en Firebase Hosting y el backend de demo sigue en Cloudflare
Workers.** No hace falta migrar la web del dueño. El plan cambia en el despliegue del panel y
en unos detalles de configuración, no en la arquitectura ni en los costes.

### Por qué el backend no se mueve a Firebase

- Firebase Hosting solo puede reenviar rutas (`rewrites`) a ficheros propios, a Cloud Functions
  o a Cloud Run. **No puede hacer de proxy hacia una URL externa**, así que `/cira/api` no se
  puede apuntar al Worker desde Firebase.
- Llevar el backend a Cloud Functions o Cloud Run obliga al plan **Blaze** (de pago por uso,
  con tarjeta y sin tope duro de gasto), trae arranques en frío que empeoran la latencia de las
  herramientas de voz y rompe la regla de coste cero con tope.
- Workers Free da 100 000 peticiones al día y no tiene arranques en frío apreciables: sobra
  para una demo de portafolio.

### Lo que sí cambia

1. **Dos orígenes, CORS obligatorio.** El panel vive en el dominio del dueño y el Worker en otro
   (`cira-demo.<cuenta>.workers.dev` al principio). El Worker:
   - responde al `OPTIONS` previo y solo acepta los orígenes de una lista cerrada (los dominios
     de Firebase del sitio, el dominio definitivo cuando exista y `localhost` para desarrollo);
   - nunca devuelve `Access-Control-Allow-Origin: *`;
   - autentica con **token en la cabecera `Authorization`**, no con cookies: así no le afecta el
     bloqueo de cookies de terceros de los navegadores y no hace falta `credentials`.
2. **El panel se compila para `/cira/`.** Vite con `base: '/cira/'`, rutas del cliente bajo ese
   prefijo y una regla en `firebase.json` de la web del dueño: `/cira/**` → `/cira/index.html`.
   Las claves de `localStorage` llevan prefijo `cira:` porque el panel comparte origen con el
   resto de la web.
3. **Un solo despliegue para todo el sitio.** `firebase deploy` sustituye el sitio entero, así que
   no puede haber dos repos desplegando al mismo sitio. El repo de Cira genera el paquete
   estático y este se copia a `public/cira/` del repo de la web del dueño, que es quien
   despliega (a mano al principio, luego con una GitHub Action).
4. **Cabeceras de seguridad para `/cira/**`** en `firebase.json`: CSP que permita solo el Worker,
   Vapi y su proveedor WebRTC (Daily) y Turnstile, y `Permissions-Policy` con el micrófono
   habilitado solo para el propio origen. Los dominios exactos se fijan en la fase 5 probando
   una llamada real.
5. **El vídeo no va en Firebase.** El plan gratuito de Firebase Hosting da 10 GB de
   almacenamiento y **360 MB de transferencia al día**: un vídeo de 15-20 MB se los comería con
   unas 20 visitas. Se sirve desde YouTube sin listar o Cloudflare R2 (salida gratuita). El panel
   sí cabe de sobra (se mide su peso en la fase 5).

### Lo que no cambia

- **Vapi**: la clave pública admite una lista de orígenes permitidos (esquema + host, sin ruta).
  Se pone el origen de la web del dueño, no el del Worker. Las llamadas de Vapi a las
  herramientas van de servidor a servidor contra el Worker y no pasan por CORS.
- **Turnstile**: admite dominios que no estén en Cloudflare (hasta 10 por widget en el plan
  gratuito, sin rutas). Se registra el dominio de Firebase y, cuando exista, el definitivo. La
  verificación del token la hace el Worker.
- **Ruta y no subdominio**: sigue siendo la recomendación. Ni Vapi ni Turnstile miran la ruta.
- **Costes**: siguen siendo 0 $ fijos para la demo.

### Dominio por definir

- **Mientras no haya dominio**: el panel se sirve en el dominio actual del sitio de Firebase
  (`<proyecto>.web.app/cira`) y el Worker en `workers.dev`. Todo funciona igual.
- **Cuando se elija el dominio**: se conecta a Firebase Hosting como dominio personalizado y se
  añade a las listas de orígenes del Worker, de Vapi y de Turnstile (tres sitios: dejarlo en una
  lista de comprobación de la fase 7).
- **Opcional**: si las DNS del dominio se gestionan en Cloudflare, el Worker puede pasar a
  `api.<dominio>` (los dominios propios de Workers exigen que la zona esté en Cloudflare).
  Firebase convive con eso usando registros DNS sin proxy. Si las DNS están en otro sitio, el
  Worker se queda en `workers.dev` y no pasa nada.

## Diseño del agente Cira

**Qué hace (lo mismo que Marta)**: reservar, consultar disponibilidad, modificar y anular, con
la mesa asignada por el servidor; responder sobre la carta y los 14 alérgenos sin afirmar nunca
que un plato es apto si el dato no lo dice; preguntar por alergias y repetir todos los datos
esperando un «sí» antes de reservar; entender fechas habladas, horario de servicio y silla
extra; pasar a una persona los grupos de 10 o más; aviso de protección de datos al empezar.
**Solo en español**; el multilingüe queda documentado como línea futura.

**Un solo guion**: el de Marta hoy vive solo en Vapi. Se pasa al repo y Cira es la única versión
del prompt, compartida por la voz, el simulador de texto y el WhatsApp simulado. Cira es un
asistente de Vapi nuevo, con su clave pública restringida; Marta sigue atendiendo al Rincón
hasta el apagado de la fase 2.

**Conocimiento del restaurante desde la base de datos**: carta (con alérgenos estructurados),
horarios, mesas e información del local (dirección, políticas, preguntas frecuentes, en una
tabla nueva `info_local`), todo ficticio. Se edita desde el panel. Al empezar cada llamada, el
backend lee esos datos y se los entrega a Cira como variables del asistente, así contesta sobre
la carta o los horarios sin consultar herramientas. Las herramientas quedan solo para
disponibilidad y reservas.

**Latencia baja**: objetivo por debajo de 1,5-2 s desde que el visitante deja de hablar hasta
que Cira responde.
- Modelo Claude Haiku 5.5.
- El conocimiento va en el contexto desde el inicio.
- Fin de turno ajustado para español: se prueban el detector de Deepgram y el de AssemblyAI.
- Corte inmediato cuando el visitante interrumpe.
- Voz sintetizada rápida.
- Herramientas servidas desde Cloudflare, sin arranques en frío.
- Frases cortas.
- **La fase no se da por cerrada sin una llamada de prueba real medida**, turno a turno, con los
  tiempos de Vapi.

**Frente a prompt injection («el modelo propone, el servidor decide»)**:
- El restaurante nunca sale del modelo.
- Las herramientas son estrechas y se validan en el servidor (fechas, tamaño de grupo, formato
  de teléfono, longitud de las notas).
- No hay herramientas de texto libre ni de lectura de datos ajenos.
- Carta y notas se insertan marcadas como datos, nunca como instrucciones.
- Cira no revela su guion y vuelve a la reserva ante cualquier intento.
- Datos ficticios: aunque algo fallara, no hay clientes reales.
- **Batería repetible de 20-30 ataques en el repo** (`scripts/test-inyeccion`), que se ejecuta
  con el simulador de texto antes de publicar y en cada cambio del prompt.

**Frente a spam y abuso**:
- La web no lleva clave fija: el backend emite un token de voz de un solo uso, que caduca en
  minutos y solo vale para el asistente Cira y el dominio del dueño.
- Turnstile antes de emitirlo.
- Cuotas por IP y un presupuesto global de minutos.
- Llamadas de 5 minutos como máximo (antes 3; cambiado por el dueño el 2026-12-18) y cuelgue tras 20 s de silencio.
- Secreto obligatorio en las herramientas.
- El crédito prepagado sin recarga es el tope final.

## Costes

| Concepto | Coste mensual |
|---|---|
| Firebase Hosting (plan gratuito, sitio actual del dueño) | 0 $ |
| Cloudflare Workers Free y Turnstile | 0 $ |
| Supabase Free (proyecto de demo) | 0 $ |
| Railway y Twilio | 0 $ (baja tras la fase 2) |
| Vapi: voz en vivo de la demo, crédito prepagado sin recarga | **8 $ una sola vez** (los que ya hay cargados; decisión del dueño, 2026-12-18) |
| Claude para el texto (simulador y WhatsApp simulado), con límite en la consola | **≤ 1 $** |
| **Total de la demo** | **8 $ de voz en total + ≤ 1 $/mes de texto**, con tope duro |

Hasta que se ejecute la fase 2, la producción del Rincón (Railway, Supabase de producción, Vapi
de Marta, n8n, número de teléfono) mantiene sus costes actuales. Mientras convivan, el crédito
prepagado de la demo debe estar separado del de Marta para que el tope de la demo no corte
llamadas reales.

**Qué compran 8 $** (configuración vigente en `worker/wrangler.toml`): a 0,10-0,13 $ por minuto,
el Worker se reserva **50 minutos en total** (`VOZ_MINUTOS_TOTAL`, no se renueva; deja margen para
redondeos), con un tope de **10 minutos al día** (`VOZ_MINUTOS_DIA`, dos llamadas de 5 minutos),
**5 minutos por llamada** (`VOZ_SEGUNDOS_MAX` = 300 y `maxDurationSeconds` del asistente), 3 llamadas
al día por IP y 2 a la vez. Si se agota cualquiera de los topes, la web pasa al vídeo o al chat de
texto y nada se rompe. Si se recarga Vapi, basta con subir `VOZ_MINUTOS_TOTAL`. El coste real por
minuto se confirma en la llamada de prueba.

## Fases, días y dependencias

| Fase | Contenido | Días | Depende de | Estado |
|---|---|---|---|---|
| **0 · Sí y preparación** | Decisiones; plan vigente en `docs/PLAN.md`; SVG del símbolo y colores en el repo | 0,5 | — | Aprobado. Plan guardado; falta el SVG |
| **1 · Higiene de seguridad** | Rotar claves (`service_role` de Supabase, Anthropic, Vapi) sin cortar la producción del Rincón mientras siga viva; buscar secretos en todo el historial de git; `npm audit fix`; quitar rutas locales y datos reales de los documentos | 0,5-1 | 0 | En curso |
| **2 · Apagado ordenado del Rincón Venezolano** | Exportar y archivar fuera del repo, cifrado, los datos de Supabase y la configuración de Marta (los scripts de respaldo de Vapi ya existen) y de n8n; desactivar Marta y los flujos de n8n; dar de baja Railway; liberar número y suscripciones; redactar el caso real para el portafolio **sin datos de clientes** | 0,5 | 0 (sí expreso del dueño) y 1 | Inventario en preparación. **No se ejecuta sin el sí expreso del dueño** |
| **3 · Recortar y unificar el código** | Esquema de Supabase versionado + semilla del restaurante ficticio con carta y alérgenos completos; retirar Airtable, recordatorios reales, `autoSync`, conectores y el WhatsApp antiguo; prompt único de Cira en el repo. Si la fase 2 aún no se ha ejecutado, nada de lo retirado puede romper la producción del Rincón | 1,5-2 | 1 | Hecha, en revisión (rama `claude/project-thread-m1xfuu`). Restaurante ficticio: **Bomakafe**. Queda `dialectoMarta.js` hasta confirmar el apagado; el guion definitivo pasa a la fase 6 |
| **4 · Identidad Cira y rediseño del plano** | Tokens de la paleta, Saira Extra Condensed en titulares, símbolo, favicon y wordmark, colores de éxito y error, modo claro y **modo oscuro**. **Mesas, sillas, paredes y decoración rediseñadas con la paleta nueva**. Pasada visual por todas las vistas | 3-4 | 0 (SVG y colores). En paralelo a 5 y 6 | Pendiente |
| **5 · Backend de demo en Cloudflare** | Worker con la API del panel, tokens de voz, herramientas, simulador de texto, cuotas, Turnstile y **CORS con lista cerrada**; Supabase de demo; reinicio nocturno; «entrar como demo»; bandeja de mensajes simulados; panel compilado para `/cira/` | 3-4 | 3 | Hecho en local (`worker/`), sin desplegar: pasos del dueño en `worker/README.md` |
| **6 · Agente Cira en Vapi** | Tabla `info_local`; conocimiento por variables; asistente con la latencia ajustada; orígenes permitidos; tope de gasto; **llamada de prueba real medida**; **batería de inyección en el repo** | 2,5-3 | 5 | Pendiente |
| **7 · Escaparate de portafolio** | Paquete del panel en `public/cira/` de la web del dueño y despliegue en Firebase; cabeceras de seguridad en `firebase.json`; aviso de privacidad antes de la llamada; vídeo de 60-90 s alojado fuera de Firebase; README y caso de estudio (sin datos de clientes del Rincón); CI ligero; repo público | 1-1,5 | 4 **cerrada** y 6 | En PR: llamada web, chat, kit de Firebase, README, caso de estudio, CI, guion y script del repo. Faltan el despliegue, el dominio, el vídeo y publicar (dueño) |

**Total: unos 12-16 días.** Camino crítico: 0 → 1 → 3 → 5 → 6 → 7. La identidad (fase 4)
avanza en paralelo, pero **tiene que estar cerrada y aprobada antes de grabar el vídeo y montar
el escaparate**. La fase 7 ya no espera a que exista una web en Cloudflare Pages: la web del
dueño ya está en Firebase Hosting.

## Ajustes a tener en cuenta

1. **El SVG del símbolo no está en el repo ni en la carpeta del proyecto.** Hace falta subirlo
   antes de la fase 4.
2. **El rojo de error `#A63A2E` y la terracota `#A95A44` casi no se distinguen** (1,3 : 1). Sobre
   crema los dos cumplen como texto (error 5,8 : 1, éxito `#237A57` 4,7 : 1). Regla: un error
   siempre lleva icono y texto, nunca solo color, y la mesa ocupada usa la terracota, nunca el
   rojo de error. En modo oscuro hacen falta variantes más claras de los dos.
3. **Repo público sin reescribir la historia**: se propone publicar un **repo nuevo con un único
   commit limpio** y dejar el actual privado como archivo. Si se prefiere conservar la historia,
   se reescribe con `git filter-repo`, pero solo con el sí del dueño.
4. **Privacidad de los visitantes**: la voz pasa por Vapi y sus proveedores, y por Claude. Antes
   de abrir el micrófono, la web muestra un aviso breve y pide consentimiento. Las grabaciones y
   transcripciones de Vapi del asistente Cira se configuran para no guardarse o borrarse pronto.
5. **El archivo del Rincón contiene datos personales reales** (clientes y teléfonos): se guarda
   cifrado y fuera del repo, con un plazo de conservación y borrado definido según la LOPD.
6. **Separación total entre demo y producción** mientras convivan: proyecto de Supabase,
   asistente de Vapi, claves y secretos distintos. Nada de la demo lee ni escribe datos del Rincón.

## Decisiones pendientes

| # | Decisión | Recomendación |
|---|---|---|
| 1 | **Apagar la producción del Rincón Venezolano** en el orden de la fase 2 | Sí. Nada se apaga sin este sí expreso |
| 2 | **Aprobar los colores** de éxito `#237A57` y error `#A63A2E`, con sus variantes para modo oscuro | Sí, con la regla de icono y texto en los errores |
| 3 | **Entregar el SVG del símbolo** y aprobar el rediseño del plano antes de grabar el vídeo | — |
| 4 | **Dominio** de la web y ruta de la demo | Ruta `/cira`. Mientras tanto, el dominio actual de Firebase |
| 5 | **Acceso al despliegue de la web del dueño** (repo o proyecto de Firebase) para la fase 7, o quién copia el paquete y despliega | Acceso al repo de la web para automatizarlo |
| 6 | **Dónde están las DNS** del dominio cuando se elija | Cloudflare, si se quiere `api.<dominio>`; si no, el Worker sigue en `workers.dev` |
| 7 | **Repo público**: nuevo y limpio, o el actual con la historia reescrita | Repo nuevo y limpio |
| 8 | **Cuánto se conserva el archivo del Rincón** antes de borrarlo | El mínimo que exija la LOPD; luego borrarlo |

---
*Precios y límites consultados el 17-12-2026 en las páginas oficiales:
[Firebase pricing](https://firebase.google.com/pricing),
[Firebase Hosting config](https://firebase.google.com/docs/hosting/full-config),
[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/),
[Workers custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/),
[Turnstile hostnames](https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/),
[Vapi API keys](https://docs.vapi.ai/security-and-privacy/api-keys). Contrastes con la fórmula
WCAG 2.1. Los días son estimaciones; el coste por minuto se confirma en la llamada de prueba.*
