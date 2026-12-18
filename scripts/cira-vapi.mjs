#!/usr/bin/env node
/**
 * Gestión del asistente «Cira» en Vapi desde el repo.
 *
 *   node scripts/cira-vapi.mjs plan [--perfil A|B|C] [--datos fichero.json]
 *       Sin red. Genera agente-cira/asistente.ejemplo.json con la configuración
 *       completa (URL y secreto de ejemplo) para revisarla antes de crear nada.
 *
 *   node scripts/cira-vapi.mjs crear --si [--perfil A]
 *       Crea el asistente en la cuenta de Vapi. Crearlo no gasta crédito, pero es
 *       un cambio en la cuenta: exige --si. Se niega si CIRA_ASSISTANT_ID ya existe.
 *
 *   node scripts/cira-vapi.mjs actualizar --si [--perfil B]
 *       Reenvía la configuración completa (prompt, voz, transcriptor, topes) a
 *       CIRA_ASSISTANT_ID. Útil para cambiar de perfil entre llamadas de prueba.
 *
 *   node scripts/cira-vapi.mjs verificar
 *       Relee CIRA_ASSISTANT_ID en Vapi (GET, no cambia nada) y comprueba los
 *       topes de la demo: 300 s por llamada, 20 s de silencio, grabación
 *       desactivada, Server URL y herramientas apuntando a CIRA_WORKER_URL con
 *       secreto. Nunca imprime el secreto. Sale con código 2 si algo no cuadra.
 *       «actualizar» la lanza sola al terminar.
 *
 *   node scripts/cira-vapi.mjs latencia <callId> [--json]
 *   node scripts/cira-vapi.mjs latencia --archivo llamada.json
 *       Mide una llamada real turno a turno (GET /call/:id) y dice si cumple el
 *       objetivo de < 1,5-2 s.
 *
 * Variables de entorno (en .env, nunca en git):
 *   VAPI_PRIVATE_KEY      clave privada de Vapi (crear, actualizar, latencia)
 *   CIRA_WORKER_URL       https://cira-demo.<cuenta>.workers.dev
 *   CIRA_VAPI_SECRET      mismo valor que VAPI_WEBHOOK_SECRET del Worker
 *   CIRA_ASSISTANT_ID     id del asistente, una vez creado
 *   CIRA_VOICE_ID         voz de ElevenLabs elegida de oído (opcional)
 *   CIRA_PERFIL           A, B o C (opcional; por defecto A)
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   del proyecto de DEMO: si están,
 *       los datos se leen de la base; si no, de agente-cira/ejemplo/bomakafe.json
 *   CIRA_SLUG             slug del restaurante ficticio (por defecto bomakafe)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { construirAsistente, revisarAsistente } from "../agente-cira/asistente.js";
import { analizarLatencia, tablaLatencia } from "../agente-cira/latencia.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://api.vapi.ai";

// .env mínimo, sin dependencias
try {
  for (const l of fs.readFileSync(path.join(RAIZ, ".env"), "utf8").split("\n")) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}

const args = process.argv.slice(2);
const orden = args[0];
const opcion = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const bandera = (n) => args.includes(`--${n}`);

function morir(msg) {
  console.error(`✖ ${msg}`);
  process.exit(1);
}

function exigir(...nombres) {
  const faltan = nombres.filter((n) => !process.env[n]);
  if (faltan.length) morir(`Faltan variables de entorno: ${faltan.join(", ")}`);
}

async function leerDatos() {
  const fichero = opcion("datos");
  if (fichero) return JSON.parse(fs.readFileSync(path.resolve(fichero), "utf8"));
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
    const slug = process.env.CIRA_SLUG || "bomakafe";
    const q = async (tabla, extra = "") => {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/${tabla}?select=*&${extra}`, {
        headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
      });
      if (!r.ok) morir(`Supabase ${tabla}: ${r.status} ${await r.text()}`);
      return r.json();
    };
    const [rest] = await q("restaurantes", `slug=eq.${encodeURIComponent(slug)}`);
    if (!rest) morir(`No existe el restaurante ${slug} en Supabase`);
    const f = `restaurante=eq.${encodeURIComponent(slug)}`;
    const [carta, turnos, infoLocal] = await Promise.all([
      q("carta", `${f}&order=orden`),
      q("turnos", f),
      q("info_local", `${f}&order=orden`),
    ]);
    console.log(`Datos leídos de Supabase: ${carta.length} platos, ${turnos.length} turnos, ${infoLocal.length} respuestas.`);
    return { restaurante: rest, carta, turnos, infoLocal };
  }
  console.log("Sin Supabase en el entorno: uso agente-cira/ejemplo/bomakafe.json.");
  return JSON.parse(fs.readFileSync(path.join(RAIZ, "agente-cira/ejemplo/bomakafe.json"), "utf8"));
}

function opcionesVoz() {
  return process.env.CIRA_VOICE_ID ? { voiceId: process.env.CIRA_VOICE_ID } : {};
}

async function vapi(metodo, ruta, cuerpo) {
  const r = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${process.env.VAPI_PRIVATE_KEY}`, "Content-Type": "application/json" },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const texto = await r.text();
  if (!r.ok) morir(`Vapi ${metodo} ${ruta}: ${r.status} ${texto}`);
  return texto ? JSON.parse(texto) : {};
}

async function plan() {
  const filas = await leerDatos();
  const perfil = opcion("perfil") || process.env.CIRA_PERFIL || "A";
  const a = construirAsistente({
    filas,
    urlWorker: "https://cira-demo.EJEMPLO.workers.dev",
    secretoHerramientas: "<CIRA_VAPI_SECRET>",
    perfil,
    voz: opcionesVoz(),
  });
  const destino = path.join(RAIZ, "agente-cira/asistente.ejemplo.json");
  fs.writeFileSync(destino, JSON.stringify(a, null, 2) + "\n");
  const prompt = a.model.messages[0].content;
  console.log(`✔ ${path.relative(RAIZ, destino)} (perfil ${perfil})`);
  console.log(`  Modelo: ${a.model.provider}/${a.model.model} · herramientas: ${a.model.tools.length}`);
  console.log(`  Prompt: ${prompt.length} caracteres (~${Math.round(prompt.length / 3.5)} tokens)`);
  console.log(`  Transcriptor: ${JSON.stringify(a.transcriber)} · voz: ${a.voice.provider}/${a.voice.model}`);
  console.log(`  Topes: ${a.maxDurationSeconds} s por llamada, cuelga tras ${a.silenceTimeoutSeconds} s de silencio`);
}

async function crear() {
  if (!bandera("si")) morir("Crear el asistente cambia la cuenta de Vapi. Repite con --si para confirmarlo.");
  exigir("VAPI_PRIVATE_KEY", "CIRA_WORKER_URL", "CIRA_VAPI_SECRET");
  if (process.env.CIRA_ASSISTANT_ID) {
    morir(`Ya hay CIRA_ASSISTANT_ID=${process.env.CIRA_ASSISTANT_ID}. Usa "actualizar" para no crear un duplicado.`);
  }
  const filas = await leerDatos();
  const cuerpo = construirAsistente({
    filas,
    urlWorker: process.env.CIRA_WORKER_URL,
    secretoHerramientas: process.env.CIRA_VAPI_SECRET,
    perfil: opcion("perfil") || process.env.CIRA_PERFIL || "A",
    voz: opcionesVoz(),
  });
  const r = await vapi("POST", "/assistant", cuerpo);
  console.log(`✔ Asistente creado: ${r.id} (${r.name})`);
  console.log("  Siguiente paso: guarda CIRA_ASSISTANT_ID en .env y en los secretos del Worker.");
}

async function actualizar() {
  if (!bandera("si")) morir("Actualizar cambia el asistente en Vapi. Repite con --si para confirmarlo.");
  exigir("VAPI_PRIVATE_KEY", "CIRA_WORKER_URL", "CIRA_VAPI_SECRET", "CIRA_ASSISTANT_ID");
  const filas = await leerDatos();
  const perfil = opcion("perfil") || process.env.CIRA_PERFIL || "A";
  const cuerpo = construirAsistente({
    filas,
    urlWorker: process.env.CIRA_WORKER_URL,
    secretoHerramientas: process.env.CIRA_VAPI_SECRET,
    perfil,
    voz: opcionesVoz(),
  });
  const r = await vapi("PATCH", `/assistant/${process.env.CIRA_ASSISTANT_ID}`, cuerpo);
  console.log(`✔ Asistente actualizado: ${r.id} · perfil ${perfil}`);
  console.log("\nReleyendo el asistente en Vapi…");
  await verificar();
}

async function verificar() {
  exigir("VAPI_PRIVATE_KEY", "CIRA_ASSISTANT_ID", "CIRA_WORKER_URL");
  const a = await vapi("GET", `/assistant/${process.env.CIRA_ASSISTANT_ID}`);
  console.log(`Asistente: ${a.name} (${a.id}) · modelo ${a.model?.provider}/${a.model?.model} · voz ${a.voice?.provider}/${a.voice?.voiceId}`);
  const { filas, ok } = revisarAsistente(a, process.env.CIRA_WORKER_URL);
  for (const [nombre, valor, bien, esperado] of filas) {
    console.log(`  ${bien ? "✔" : "✖"} ${nombre}: ${valor ?? "—"}${bien ? "" : `  (debe ser ${esperado})`}`);
  }
  if (ok) console.log("✔ Cira cumple los topes de la demo.");
  else {
    console.log("✖ Cira NO cumple los topes de la demo: no hagas llamadas hasta corregirlo.");
    process.exitCode = 2;
  }
}

async function latencia() {
  const archivo = opcion("archivo");
  let llamada;
  if (archivo) {
    llamada = JSON.parse(fs.readFileSync(path.resolve(archivo), "utf8"));
  } else {
    const id = args[1];
    if (!id || id.startsWith("--")) morir("Uso: latencia <callId>  o  latencia --archivo llamada.json");
    exigir("VAPI_PRIVATE_KEY");
    llamada = await vapi("GET", `/call/${encodeURIComponent(id)}`);
  }
  const analisis = analizarLatencia(llamada);
  if (bandera("json")) console.log(JSON.stringify(analisis, null, 2));
  else console.log(tablaLatencia(analisis));
  if (analisis.veredicto.startsWith("NO_CUMPLE")) process.exitCode = 2;
}

const ordenes = { plan, crear, actualizar, verificar, latencia };
if (!ordenes[orden]) {
  console.log("Órdenes: plan | crear --si | actualizar --si | verificar | latencia <callId>. Detalles al principio de este fichero.");
  process.exit(orden ? 1 : 0);
}
await ordenes[orden]();
