/**
 * Simulador de texto del panel en el servidor Express (desarrollo local).
 *
 * Mismo contrato que el Worker de la demo (worker/src/rutas/simulador.js), para
 * que el panel use una sola llamada, `api.simTurno`, contra los dos backends:
 *
 *   POST /api/sim/turno { mensajes: [{ role: 'user' | 'assistant', content }] }
 *     → { respuesta, herramientas: [{ nombre, args, resultado }], fin? }
 *
 * El visitante hace de cliente y escribe; Cira responde con el MISMO código que
 * atiende la voz (src/services/agente.js, sobre Supabase). Si Cira crea una
 * reserva, se crea de verdad y aparece sola en el plano.
 *
 * El navegador solo manda texto: nunca resultados de herramientas. El bucle de
 * herramientas ocurre entero aquí. Exige login: el restaurante sale del JWT.
 *
 * Diferencia con el Worker: aquí no hay Guardian (cuotas, topes por
 * conversación) ni la validación de agente-cira; este servidor no es público.
 */

const express = require("express");
const Anthropic = require("@anthropic-ai/sdk");
const { tools } = require("../config/tools");
const agente = require("../services/agente");
const { buildVoiceSystemPrompt } = require("../config/voicePrompt");
const { requireAuth } = require("./auth");

const router = express.Router();

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Claude Haiku 5.5, el modelo elegido en el plan para Cira.
const AGENT_MODEL = process.env.CIRA_MODEL || "claude-haiku-5-5";
const MAX_RONDAS = 4;
const MAX_MENSAJES = 30;
const MAX_CARACTERES = 800;
// En el simulador no hay número entrante: teléfono ficticio fijo.
const TELEFONO_SIMULADO = "+34600000000";

router.use("/api/sim", requireAuth);

function anthropicTools() {
  return tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
}

function sanearMensajes(mensajes) {
  if (!Array.isArray(mensajes) || mensajes.length === 0 || mensajes.length > MAX_MENSAJES) return null;
  const limpios = [];
  for (const m of mensajes) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null;
    const texto = m.content.slice(0, MAX_CARACTERES).trim();
    if (texto) limpios.push({ role: m.role, content: texto });
  }
  if (!limpios.length || limpios[0].role !== "user" || limpios.at(-1).role !== "user") return null;
  return limpios;
}

router.post("/api/sim/turno", async (req, res) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(503).json({ error: "simulador_no_configurado", mensaje: "El simulador no está disponible ahora mismo." });
  }
  const historial = sanearMensajes(req.body && req.body.mensajes);
  if (!historial) return res.status(400).json({ error: "mensajes_invalidos" });

  const usadas = [];
  try {
    const system = buildVoiceSystemPrompt(TELEFONO_SIMULADO, req.restaurant.nombre, { zona: req.restaurant.zonaHoraria });

    for (let ronda = 0; ronda < MAX_RONDAS; ronda++) {
      const r = await anthropic.messages.create({
        model: AGENT_MODEL,
        max_tokens: 2048,
        system,
        tools: anthropicTools(),
        messages: historial,
      });

      const llamadas = r.content.filter((b) => b.type === "tool_use");
      if (r.stop_reason !== "tool_use" || llamadas.length === 0) {
        const texto = r.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
        return res.json({ respuesta: texto || "Perdona, ¿me lo repites?", herramientas: usadas });
      }

      historial.push({ role: "assistant", content: r.content });
      const resultados = [];
      for (const c of llamadas) {
        const args = { ...c.input };
        if (c.name === "create_reservation" || c.name === "cancel_reservation") {
          args.customer_phone = args.customer_phone || TELEFONO_SIMULADO;
        }
        let resultado;
        try {
          resultado = await agente.ejecutar(c.name, args, {
            customer_phone: TELEFONO_SIMULADO,
            restaurante: req.restaurant,
            channel: "simulador",
          });
        } catch (err) {
          console.error(`[callSim] ${c.name} falló:`, err.message);
          resultado = { ok: false, codigo: "ERROR_SISTEMA", mensaje: "Ha fallado el sistema de reservas." };
        }
        usadas.push({ nombre: c.name, args, resultado });
        resultados.push({ type: "tool_result", tool_use_id: c.id, content: JSON.stringify(resultado) });
      }
      historial.push({ role: "user", content: resultados });
    }
    res.json({ respuesta: "Perdona, me he liado. ¿Me lo repites en una frase?", herramientas: usadas });
  } catch (err) {
    console.error("[callSim] error en /api/sim/turno:", err.message);
    res.status(500).json({ error: "simulador_error", mensaje: "Cira no ha podido responder. Inténtalo de nuevo." });
  }
});

module.exports = router;
