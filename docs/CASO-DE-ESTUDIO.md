# Caso de estudio · Cira, una recepcionista de voz para restaurantes

*De un piloto real a una demo pública con tope de gasto. Julio-diciembre de 2026.*

> Este documento no contiene datos de clientes: ni nombres, ni teléfonos, ni
> grabaciones, ni identificadores de llamadas. El restaurante del piloto aparece
> como «el restaurante piloto». La demo pública funciona sobre **Casa Olmo**, un
> restaurante inventado.

## En una frase

Cira coge el teléfono de un restaurante, entiende lo que pide el cliente, consulta la
agenda real del local y deja la reserva hecha en el mismo plano de mesas que usa el
equipo, o pasa la llamada a una persona cuando no debe decidir ella.

## El problema

Un restaurante pequeño pierde reservas en la hora punta, cuando el teléfono suena y
nadie puede soltar lo que tiene entre manos. Y dedica mucho tiempo a responder siempre
lo mismo: a qué hora abrís, si hay mesa para ocho, qué platos llevan gluten. Las
soluciones de reservas online no lo resuelven: buena parte de la clientela sigue
llamando.

## Fase 1 · El piloto real (julio-noviembre de 2026)

Cira (entonces con otro nombre) atendió en pruebas el teléfono de un restaurante de
cocina venezolana.

**Arquitectura del piloto**

- Voz con **Vapi** (transcripción, voz sintética y turnos de palabra) y un modelo de
  Claude decidiendo qué decir y qué herramienta usar.
- **Backend propio en Node.js** con las herramientas: disponibilidad, alta, cambio y
  anulación de reservas, carta con los 14 alérgenos y paso a una persona.
- **Panel del equipo** en React: plano de mesas, agenda, carta y clientes. Las reservas
  que hacía la voz aparecían solas en el plano.
- Datos primero en **Airtable** (rápido para validar con el equipo) y, desde agosto, en
  **Supabase** (PostgreSQL), con aislamiento por restaurante obligatorio en cada
  consulta.

### Tres cosas que enseñó el piloto

**1. Un modelo de lenguaje promete lo que no ha comprobado.** En una llamada real, un
cliente pidió mesa para 9 un viernes. La herramienta dijo que a las 22:00 no había
sitio, y el agente ofreció las 21:00 *sin consultarlo*. Al intentar guardarla, falló.
El cliente, con razón molesto, colgó sin reservar.

El análisis mostró dos causas. La de fondo: la regla de sala que el restaurante daba
por hecha («si un grupo desborda por una persona, se añade una silla») nunca se había
programado, así que un grupo de 9 no cabía en ninguna mesa. La inmediata: el guion
dejaba al modelo improvisar alternativas.

La solución no fue «pedirle al modelo que no lo haga». Fue mover la decisión al
servidor: la regla de la silla extra se programó en el motor de reservas, y el texto
que el agente lee al cliente lo genera el servidor a partir de lo que de verdad ha
comprobado. Lo que se promete por teléfono es exactamente lo que se guarda.

**2. Los huecos aparecen en los bordes.** Arreglado el caso de 9, quedaba uno: un grupo
de exactamente 10 no cabía (mesa de 8 + 1 silla = 9) ni activaba el paso a una persona
(que pedía *más de* 10). Se cerró con el restaurante bajando el umbral a «10 o más», con
una prueba automática para 9, 10 y 11 personas.

**3. Una migración a medias es peor que ninguna.** El paso de Airtable a Supabase se dio
por terminado en la documentación, pero cinco piezas (el simulador, los recordatorios,
las integraciones con plataformas de reservas…) seguían escribiendo en la base antigua.
Fallaban en silencio o escribían donde el panel no miraba. Lo descubrió una auditoría
completa del código en diciembre; desde entonces el esquema de la base está versionado
en el repo y el código antiguo se retiró entero, no a medias.

### Cierre ordenado

En diciembre el proyecto cambió de rumbo: de producto para un local a pieza de
portafolio. La instalación del piloto se da de baja en orden (agente de voz, flujos de
automatización, servidor y número de teléfono) y sus datos, que eran de prueba, no pasan
a la demo. Antes de hacer público el código se revisó todo el historial de git en busca
de secretos (ninguna credencial real), se rotan las claves y el código se publica en un
repositorio nuevo, con un único commit limpio.

<!-- REVISAR antes de publicar: confirmar que el apagado y la rotación ya se hicieron y pasar estas frases a pasado. -->

## Fase 2 · La demo pública (diciembre de 2026)

El objetivo: que cualquiera pueda **hablar con Cira desde el navegador**, ver la reserva
aparecer en el plano y entender cómo está hecho, **sin coste fijo** y sin que un uso
abusivo pueda generar una factura.

```
Navegador (web del autor, /cira)
  ├─ Panel de Cira (estático) ─────────────── Firebase Hosting
  ├─ Turnstile (anti-bots) ────────────────── Cloudflare
  ├─ API, herramientas, cuotas ────────────── Cloudflare Workers Free ──► Supabase Free (solo demo)
  ├─ Llamada de voz ──► Vapi (Cira, Claude Haiku 5.5) ──► herramientas en el Worker
  └─ Chat de texto ───► Claude Haiku 5.5 vía Worker
```

### Decisiones de diseño

| Decisión | Por qué |
|---|---|
| **Llamada web, sin número de teléfono** | Un número público atrae spam y cuesta cada mes. El micrófono del navegador, con Turnstile delante, no |
| **Crédito prepagado sin recarga** (≈ 10 $/mes) | El tope de gasto lo pone el proveedor, no un contador mío que podría fallar. Al agotarse, la página muestra un vídeo grabado |
| **Cuotas en el servidor**: 3 llamadas al día por IP, 2 a la vez, minutos repartidos por días | Que un solo visitante no se coma el mes |
| **Token de voz de 2 minutos + ticket de un solo uso** | El navegador no puede cambiar el prompt, la voz ni la duración de Cira; sin ticket válido, el servidor cuelga |
| **«El modelo propone, el servidor decide»** | Cada argumento de herramienta se valida (fechas, tamaño de grupo, longitud de notas) y hay topes por conversación. Un ataque de *prompt injection* que convenza al modelo sigue chocando con el servidor |
| **Batería de inyección en el repo** | 29 ataques repetibles (`scripts/test-inyeccion/`): sin red contra la validación, y con el modelo real o contra la demo desplegada |
| **El conocimiento del local nunca viaja desde el navegador** | Carta, alérgenos y horarios se leen de la base y se escriben en el asistente desde el servidor |
| **Datos ficticios que se reinician cada noche** | Cualquiera puede reservar, editar la carta o mover mesas sin estropear la demo al siguiente |
| **Aviso de privacidad y consentimiento antes del micrófono** | La voz pasa por terceros (Vapi y sus proveedores, Anthropic). El visitante lo sabe antes de hablar; el audio no se graba |
| **Latencia medida con llamadas reales** | En voz, cada medio segundo se nota. Modelo rápido, respuestas cortas y turnos de palabra ajustados; `agente-cira/latencia.js` analiza cada llamada de prueba |

### Lo que se reutilizó y lo que no

El motor de reservas (`src/services/agente.js` y `repo/`) es el mismo del piloto, con
sus reglas de sala y sus pruebas. El Worker de la demo lo importa tal cual. Se
retiraron Airtable, el WhatsApp real, los recordatorios por SMS, n8n y Make: en la demo,
los mensajes que se habrían enviado al cliente aparecen en una bandeja.

## Resultados

- **Coste fijo de la demo: 0 $.** Variable: como mucho el crédito prepagado del mes.
- **Un solo motor de reservas** para voz, texto y panel, con pruebas automáticas
  (fechas habladas, solapes, silla extra, grupos grandes, unir mesas, inyección).
- **Identidad visual propia** (Cira), modo claro y oscuro, errores siempre con icono y
  texto y no solo con color.

## Lo que haría distinto

- Escribir las reglas de sala del restaurante como pruebas **antes** de la primera
  llamada real, no después de perder una reserva.
- No dar nunca una migración por terminada en un documento: el criterio es «no queda
  ninguna importación del sistema antiguo», y se comprueba con una búsqueda, no con
  memoria.
- Poner el tope de gasto en el proveedor desde el primer día.
