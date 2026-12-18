/**
 * Configuración del asistente «Cira» de Vapi, versionada en el repo.
 *
 * construirAsistente() devuelve el cuerpo de POST /assistant (crear) y
 * cuerpoActualizacion() el de PATCH /assistant/:id que el Worker manda cuando
 * cambian los datos del local (reinicio nocturno, ediciones del panel).
 *
 * Decisiones de latencia (objetivo: < 1,5-2 s desde que el visitante calla):
 *  - Claude Haiku 5.5 sin razonamiento y respuestas cortas (maxTokens 250).
 *  - Conocimiento del local dentro del prompt: carta y horarios sin herramientas.
 *  - Fin de turno pensado para español (perfiles A/B/C para comparar en la
 *    llamada de prueba) y corte inmediato si el visitante interrumpe.
 *  - Voz de ElevenLabs Flash v2.5 (la más rápida de la casa, multilingüe).
 *  - Herramientas en Cloudflare Workers (sin arranque en frío).
 *
 * Decisiones anti-abuso que no puede cambiar el navegador:
 *  - 5 minutos como máximo y cuelgue tras 20 s de silencio.
 *  - Sin grabación; sin análisis ni resumen posterior (cuestan dinero).
 *  - El prompt no interpola ninguna variable del cliente (solo {{now}}).
 *  - Mensajes al navegador reducidos a lo imprescindible para pintar la llamada
 *    (no se le mandan los argumentos ni los resultados de las herramientas).
 */

import { construirPrompt, primerMensaje, VERSION_PROMPT } from "./prompt.js";
import { construirConocimiento } from "./conocimiento.js";
import { paraVapi } from "./herramientas.js";

export const MODELO = { provider: "anthropic", model: "claude-haiku-5-5" };

/**
 * Perfiles de transcripción y fin de turno a comparar en la llamada real.
 * A es el de partida; B y C se prueban si A va lento o corta al visitante.
 */
export const PERFILES = {
  // Deepgram Nova-3 en español + detector de fin de turno de Vapi
  // (el que Vapi recomienda para idiomas distintos del inglés).
  // Los tiempos de transcriptionEndpointingPlan vienen de María (asistente
  // «Recepcionista Restaurante (sandbox)»), que ya se probó con llamadas reales.
  A: {
    transcriber: { provider: "deepgram", model: "nova-3", language: "es" },
    startSpeakingPlan: {
      waitSeconds: 0.4,
      smartEndpointingPlan: { provider: "vapi" },
      transcriptionEndpointingPlan: { onPunctuationSeconds: 0.3, onNoPunctuationSeconds: 1.2, onNumberSeconds: 0.7 },
    },
  },
  // Deepgram Flux multilingüe: el propio transcriptor decide el fin de turno.
  B: {
    transcriber: { provider: "deepgram", model: "flux-general-multi", language: "es" },
    startSpeakingPlan: { waitSeconds: 0.2 },
  },
  // AssemblyAI streaming: fin de turno con su marca end_of_turn.
  C: {
    transcriber: { provider: "assembly-ai", language: "es" },
    startSpeakingPlan: { waitSeconds: 0.2 },
  },
};

export const VOZ_POR_DEFECTO = {
  provider: "11labs",
  model: "eleven_flash_v2_5",
  // «sarah», la voz que el dueño eligió para María. Se cambia con CIRA_VOICE_ID.
  voiceId: "sarah",
  stability: 0.5,
  similarityBoost: 0.75,
  optimizeStreamingLatency: 3,
};

/**
 * Bloque `model` completo. Vapi sustituye el objeto `model` entero en un PATCH,
 * así que siempre se manda con proveedor, herramientas y mensajes.
 */
function bloqueModelo({ filas, urlWorker, secretoHerramientas }) {
  const { texto, resumen } = construirConocimiento(filas);
  const prompt = construirPrompt({
    conocimiento: texto,
    nombreRestaurante: filas?.restaurante?.nombre,
    canal: "voz",
  });
  return {
    resumen,
    model: {
      ...MODELO,
      // Sin razonamiento: cada turno empieza a hablar antes. Haiku 5.5 rechaza
      // temperaturas distintas de la de serie, así que no se fija.
      reasoningEffort: "none",
      maxTokens: 250,
      messages: [{ role: "system", content: prompt }],
      tools: paraVapi({ urlHerramientas: `${urlWorker}/vapi/tools`, secreto: secretoHerramientas }),
    },
  };
}

/**
 * Cuerpo de POST https://api.vapi.ai/assistant.
 *
 * @param {{
 *   filas: object,                 // { restaurante, carta, turnos, infoLocal } desde Supabase
 *   urlWorker: string,             // https://cira-demo.<cuenta>.workers.dev (sin barra final)
 *   secretoHerramientas: string,   // el mismo valor que VAPI_WEBHOOK_SECRET del Worker
 *   perfil?: "A"|"B"|"C",
 *   voz?: object,
 * }} opciones
 */
export function construirAsistente({ filas, urlWorker, secretoHerramientas, perfil = "A", voz = {} }) {
  if (!urlWorker || !/^https:\/\//.test(urlWorker)) throw new Error("urlWorker debe ser una URL https");
  if (!secretoHerramientas) throw new Error("Falta secretoHerramientas");
  const p = PERFILES[perfil];
  if (!p) throw new Error(`Perfil desconocido: ${perfil}`);
  const base = urlWorker.replace(/\/+$/, "");
  const { model, resumen } = bloqueModelo({ filas, urlWorker: base, secretoHerramientas });
  const nombre = filas?.restaurante?.nombre || "restaurante";

  return {
    name: `Cira · demo ${nombre}`.slice(0, 40),
    firstMessage: primerMensaje(nombre),
    firstMessageMode: "assistant-speaks-first",
    model,
    voice: { ...VOZ_POR_DEFECTO, ...voz },
    // Deepgram Nova-3 admite keyterm: ayuda a reconocer el nombre del local y de Cira.
    transcriber: p.transcriber.provider === "deepgram" && p.transcriber.model === "nova-3"
      ? { ...p.transcriber, keyterm: ["Cira", filas?.restaurante?.nombre].filter(Boolean) }
      : p.transcriber,
    startSpeakingPlan: p.startSpeakingPlan,
    // Corte rápido cuando el visitante habla encima. Una palabra (y no cero)
    // para que un «ajá» o un ruido no la interrumpa; María usaba dos.
    stopSpeakingPlan: { numWords: 1, voiceSeconds: 0.2, backoffSeconds: 1 },
    backgroundDenoisingEnabled: true,
    maxDurationSeconds: 300,
    silenceTimeoutSeconds: 20,
    endCallMessage: "Gracias por probar Cira. ¡Hasta pronto!",
    // Eventos de servidor: los recibe el Worker en /vapi/eventos.
    server: {
      url: `${base}/vapi/eventos`,
      timeoutSeconds: 10,
      headers: { "x-vapi-secret": secretoHerramientas },
    },
    serverMessages: ["status-update", "end-of-call-report"],
    // Lo mínimo para pintar la llamada en la web; nada de tool-calls.
    clientMessages: ["status-update", "speech-update", "transcript"],
    // Privacidad de los visitantes: sin grabación de audio.
    artifactPlan: { recordingEnabled: false },
    // Sin resumen ni evaluación tras la llamada: no aportan y cuestan.
    analysisPlan: {
      summaryPlan: { enabled: false },
      successEvaluationPlan: { enabled: false },
      structuredDataPlan: { enabled: false },
    },
    metadata: { proyecto: "cira-demo", prompt: VERSION_PROMPT, perfil, platos: resumen.platos, info: resumen.info },
  };
}

/**
 * Cuerpo de PATCH https://api.vapi.ai/assistant/:id cuando cambian los datos.
 * Solo toca el modelo (prompt y herramientas); voz, transcriptor y topes se
 * quedan como estén en Vapi.
 *
 * @param {{ filas: object, urlWorker: string, secretoHerramientas: string }} opciones
 */
export function cuerpoActualizacion({ filas, urlWorker, secretoHerramientas }) {
  if (!urlWorker || !secretoHerramientas) throw new Error("Faltan urlWorker o secretoHerramientas");
  const { model } = bloqueModelo({ filas, urlWorker: urlWorker.replace(/\/+$/, ""), secretoHerramientas });
  return { model };
}

/** Lo que tiene que cumplir el asistente de la demo (decisiones del dueño, 2026-12-18). */
export function revisarAsistente(a, urlWorker) {
  const base = String(urlWorker || "").replace(/\/+$/, "");
  const herramientas = (a.model && a.model.tools) || [];
  const conSecreto = (srv) => Boolean(srv && srv.headers && srv.headers["x-vapi-secret"]);
  const filas = [
    ["Duración máxima", a.maxDurationSeconds, a.maxDurationSeconds === 300, "300 s"],
    ["Cuelgue por silencio", a.silenceTimeoutSeconds, a.silenceTimeoutSeconds === 20, "20 s"],
    ["Grabación", a.artifactPlan && a.artifactPlan.recordingEnabled, a.artifactPlan?.recordingEnabled === false, "false"],
    ["Server URL", a.server && a.server.url, Boolean(base) && a.server?.url === `${base}/vapi/eventos`, `${base || "<CIRA_WORKER_URL>"}/vapi/eventos`],
    ["Secreto en Server URL", conSecreto(a.server) ? "sí" : "no", conSecreto(a.server), "sí"],
    ["Herramientas", herramientas.length, herramientas.length > 0, "> 0"],
    [
      "Herramientas → Worker con secreto",
      `${herramientas.filter((t) => t.server?.url === `${base}/vapi/tools` && conSecreto(t.server)).length}/${herramientas.length}`,
      herramientas.length > 0 && herramientas.every((t) => t.type !== "function" || (t.server?.url === `${base}/vapi/tools` && conSecreto(t.server))),
      "todas",
    ],
  ];
  return { filas, ok: filas.every((f) => f[2]) };
}
