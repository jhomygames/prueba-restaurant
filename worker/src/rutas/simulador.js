/**
 * Simulador de texto: un turno de Cira con Claude Haiku 5.5.
 *
 * Es el mismo agente que la voz (mismo prompt de agente-cira, mismas
 * herramientas, mismo ejecutor con validación y topes), pero por texto. Lo usan
 * el «simular llamada», el WhatsApp simulado y la batería de inyección
 * (scripts/test-inyeccion).
 *
 * Contrato: POST /api/sim/turno { mensajes: [{ role, content }] }
 *        → { respuesta, herramientas: [{ nombre, args, resultado }] }
 *
 * El navegador solo manda texto de usuario y asistente: nunca resultados de
 * herramientas, que podría inventarse. El bucle de herramientas ocurre entero
 * dentro de este turno, en el servidor.
 */

import Anthropic from "@anthropic-ai/sdk";
import { json, error, leerJson, entero } from "../http.js";
import { promptParaTexto } from "../conocimiento.js";
import { ejecutarHerramienta } from "../herramientas.js";
import { paraAnthropic } from "../../../agente-cira/index.js";

const MAX_MENSAJES = 30;
const MAX_CARACTERES = 800;
const MAX_RONDAS = 4;

function sanearMensajes(mensajes) {
  if (!Array.isArray(mensajes) || mensajes.length === 0 || mensajes.length > MAX_MENSAJES) return null;
  const limpios = [];
  for (const m of mensajes) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null;
    const texto = m.content.slice(0, MAX_CARACTERES).trim();
    if (!texto) continue;
    limpios.push({ role: m.role, content: texto });
  }
  // La conversación empieza y termina con el visitante.
  if (!limpios.length || limpios[0].role !== "user" || limpios.at(-1).role !== "user") return null;
  return limpios;
}

async function turno({ request, env, ip, sesion }) {
  if (!env.ANTHROPIC_API_KEY) return error(503, "simulador_no_configurado", "El simulador no está disponible ahora mismo.");

  const guardian = env.GUARDIAN.get(env.GUARDIAN.idFromName("global"));
  const porIp = await guardian.consumir(`sim:ip:${ip}`, entero(env.SIM_TURNOS_IP_HORA, 40), 3600);
  if (!porIp.ok) return error(429, "cuota_simulador", "Has usado mucho el simulador en poco tiempo. Espera un poco.", { reintentarEn: porIp.reintentarEn });
  const global = await guardian.consumir("sim:global", entero(env.SIM_TURNOS_DIA, 400), 86400);
  if (!global.ok) return error(429, "sin_presupuesto", "Por hoy el simulador ha llegado a su límite. Vuelve mañana.");

  const { mensajes } = await leerJson(request);
  const conversacion = sanearMensajes(mensajes);
  if (!conversacion) return error(400, "mensajes_invalidos");

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const system = await promptParaTexto(env);
  const usadas = [];
  const historial = [...conversacion];

  for (let ronda = 0; ronda < MAX_RONDAS; ronda++) {
    const r = await client.messages.create({
      model: env.SIM_MODELO || "claude-haiku-5-5",
      max_tokens: 1024,
      // Respuestas cortas y rápidas, como en la voz.
      output_config: { effort: "low" },
      system,
      tools: paraAnthropic(),
      tool_choice: { type: "auto" },
      messages: historial,
    });

    if (r.stop_reason === "refusal") {
      return json({ respuesta: "Eso no lo puedo atender. ¿Te ayudo con una reserva o con la carta?", herramientas: usadas });
    }

    const llamadas = r.content.filter((b) => b.type === "tool_use");
    if (r.stop_reason !== "tool_use" || llamadas.length === 0) {
      const texto = r.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      return json({ respuesta: texto, herramientas: usadas });
    }

    historial.push({ role: "assistant", content: r.content });
    const resultados = [];
    for (const c of llamadas) {
      let resultado;
      try {
        resultado = await ejecutarHerramienta(env, { nombre: c.name, args: c.input, idConversacion: `sim:${sesion.sid}`, canal: "simulador" });
      } catch (err) {
        console.error(`[simulador] error en ${c.name}:`, err.message);
        resultado = { ok: false, codigo: "ERROR_SISTEMA", mensaje: "Ha fallado el sistema de reservas." };
      }
      usadas.push({ nombre: c.name, args: c.input, resultado });
      // Tope total de la conversación: se termina, como colgaría la voz.
      if (resultado && resultado.colgar) return json({ respuesta: resultado.mensaje, herramientas: usadas, fin: true });
      resultados.push({ type: "tool_result", tool_use_id: c.id, content: JSON.stringify(resultado) });
    }
    historial.push({ role: "user", content: resultados });
  }

  return json({ respuesta: "Perdona, me he liado. ¿Me lo repites en una frase?", herramientas: usadas });
}

export const rutasSimulador = [["POST", "/api/sim/turno", turno]];
