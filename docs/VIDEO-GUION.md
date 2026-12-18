# Guion del vídeo de Cira (75 s, rango 60-90 s)

Vídeo de respaldo de la demo: se enseña cuando se agotan los minutos de voz del mes y
encabeza el README. Se aloja **fuera de Firebase** (YouTube sin listar o Cloudflare R2)
y su URL va en `VITE_VIDEO_URL`.

**Requisitos antes de grabar** (dependen de pasos del dueño):

- Identidad visual cerrada y aprobada (fase 4) y plano rediseñado.
- Worker desplegado, Supabase de demo con Casa Olmo recién reiniciado y asistente Cira
  creado en Vapi (fases 5 y 6). La llamada tiene que ser **real**, no montada.
- Modo claro, ventana a 1440 × 900, zoom del navegador al 100 %, sin extensiones ni
  pestañas a la vista. Grabar audio del sistema y del micrófono en pistas separadas.
- Quien llama dice un nombre de pila inventado. Nada de datos reales en pantalla.

## Escenas

| # | Tiempo | Imagen | Audio / rótulo |
|---|---|---|---|
| 1 | 0:00-0:06 | Símbolo de Cira sobre crema; aparece el wordmark | Rótulo: **«Cira. La recepcionista que nunca deja sonar el teléfono.»** Música suave, sin voz |
| 2 | 0:06-0:14 | Plano de Casa Olmo con un turno de cena a medias, mesas ocupadas y reservadas | Voz en off (autor): «Un viernes a las nueve, nadie en sala puede coger el teléfono. Cira sí.» |
| 3 | 0:14-0:20 | Clic en **Llamar a Cira** → aviso de privacidad → se marca la casilla → Turnstile → permiso del micrófono | Rótulo pequeño: «Antes de hablar, el visitante sabe adónde va su voz.» |
| 4 | 0:20-0:50 | Llamada real con la transcripción en pantalla. Guion orientativo del cliente: «Hola, quería mesa para mañana a las nueve, somos cuatro.» → Cira comprueba y pregunta el nombre → «Lucía. Una de nosotras es celíaca.» → Cira lo anota, confirma en voz alta todos los datos y da el código | Audio de la llamada, sin música. Rótulos breves cuando Cira usa una herramienta: «consulta la agenda real», «guarda la reserva» |
| 5 | 0:50-0:58 | Se cierra el modal: la reserva aparece en el plano y en la agenda con la nota de alergia; se abre la bandeja con la confirmación que se habría enviado | Voz en off: «La reserva está en el plano del equipo al momento, con la alergia anotada.» |
| 6 | 0:58-1:06 | Corte rápido: chat de texto, pregunta «Somos 12 el sábado» → Cira explica que lo atiende una persona y deja aviso al encargado | Voz en off: «Y sabe cuándo no le toca decidir a ella.» |
| 7 | 1:06-1:15 | Diagrama de arquitectura del README, luego la URL de la demo y del repo | Voz en off: «Vapi, Claude y Supabase, con tope de gasto y defensas contra manipulación. Pruébala tú.» Rótulo: URL de la demo · URL del repo |

## Notas de producción

- **Plan B si la llamada sale mal**: grabar 3 o 4 llamadas y quedarse con la más
  natural. No se edita lo que dice Cira dentro de una toma: se puede recortar silencio
  entre turnos, pero no cambiar el orden ni montar frases (sería mentir sobre la latencia).
- Indicar en el vídeo o en la descripción que la latencia es la real si no se ha
  recortado; si se recortan silencios, decirlo.
- Subtítulos incrustados en español (muchos lo verán sin sonido) y fichero `.srt`
  aparte para YouTube.
- Exportar 1080p, H.264, < 20 MB si va a R2. Miniatura: el plano con la reserva recién
  creada y el símbolo.
- La música, con licencia libre y citada en la descripción.
