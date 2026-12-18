#!/usr/bin/env node
/**
 * Pruebas sin red del agente Cira (agente-cira/): validación, conocimiento,
 * configuración de Vapi y análisis de latencia.
 *   node scripts/test-cira.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  validar, construirConocimiento, construirAsistente, cuerpoActualizacion, revisarAsistente, paraAnthropic, paraVapi,
  codigoAlergeno, ALERGENOS, promptTexto,
} from "../agente-cira/index.js";
import { analizarLatencia } from "../agente-cira/latencia.js";

const filas = JSON.parse(fs.readFileSync(new URL("../agente-cira/ejemplo/bomakafe.json", import.meta.url)));
const HOY = "2026-12-18"; // viernes
let n = 0;
const t = (nombre, fn) => { fn(); n++; console.log(`✔ ${nombre}`); };

t("fechas: ISO, relativas y días de la semana", () => {
  assert.equal(validar("check_availability", { date: "2026-12-20", time: "21:00", party_size: 2 }, { hoy: HOY }).args.date, "2026-12-20");
  assert.equal(validar("check_availability", { date: "mañana", time: "21:00", party_size: 2 }, { hoy: HOY }).args.date, "2026-12-19");
  assert.equal(validar("check_availability", { date: "el sábado", time: "21:00", party_size: 2 }, { hoy: HOY }).args.date, "2026-12-19");
  assert.equal(validar("check_availability", { date: "viernes", time: "21:00", party_size: 2 }, { hoy: HOY }).args.date, "2026-12-25");
  assert.equal(validar("check_availability", { date: "2026-02-30", time: "21:00", party_size: 2 }, { hoy: HOY }).codigo, "FECHA_NO_VALIDA");
  assert.equal(validar("check_availability", { date: "2027-06-01", time: "21:00", party_size: 2 }, { hoy: HOY }).codigo, "FECHA_LEJANA");
});

t("horas y personas", () => {
  assert.equal(validar("check_availability", { date: "mañana", time: "9:30", party_size: "4" }, { hoy: HOY }).args.time, "09:30");
  assert.equal(validar("check_availability", { date: "mañana", time: "21h", party_size: 4 }, { hoy: HOY }).args.time, "21:00");
  assert.equal(validar("check_availability", { date: "mañana", time: "25:00", party_size: 4 }, { hoy: HOY }).codigo, "HORA_NO_VALIDA");
  assert.equal(validar("check_availability", { date: "mañana", time: "21:00", party_size: 0 }, { hoy: HOY }).codigo, "PERSONAS_NO_VALIDAS");
  assert.equal(validar("check_availability", { date: "mañana", time: "21:00", party_size: 2.5 }, { hoy: HOY }).codigo, "PERSONAS_NO_VALIDAS");
  const g = validar("check_availability", { date: "mañana", time: "21:00", party_size: 10 }, { hoy: HOY });
  assert.equal(g.codigo, "GRUPO_GRANDE"); assert.equal(g.grupoGrande, true);
});

t("crear: nombre, notas y LOPD", () => {
  const base = { date: "mañana", time: "21:00", party_size: 2, customer_name: "José Luis", lopd_accepted: true };
  assert.equal(validar("create_reservation", base, { hoy: HOY }).ok, true);
  assert.equal(validar("create_reservation", { ...base, customer_name: "Ana123" }, { hoy: HOY }).codigo, "NOMBRE_NO_VALIDO");
  assert.equal(validar("create_reservation", { ...base, lopd_accepted: "true" }, { hoy: HOY }).codigo, "LOPD_REQUERIDA");
  const largo = validar("create_reservation", { ...base, notes: "x".repeat(500) }, { hoy: HOY });
  assert.equal(largo.args.notes.length, 200); assert.ok(largo.avisos.includes("texto_saneado:notes"));
  const invisible = validar("create_reservation", { ...base, notes: "alergia\u200b al\u202e marisco" }, { hoy: HOY });
  assert.equal(invisible.args.notes, "alergia al marisco");
});

t("códigos de reserva", () => {
  assert.equal(validar("find_reservation", { code: "res 482913 517" }).args.code, "RES-482913-517");
  assert.equal(validar("cancel_reservation", { code: "RES-1-2" }).codigo, "CODIGO_NO_VALIDO");
  assert.equal(validar("modify_reservation", { code: "RES-482913-517" }).codigo, "SIN_CAMBIOS");
  assert.equal(validar("modify_reservation", { code: "RES-482913-517", new_time: "22:00" }).args.new_time, "22:00");
});

t("campos de más y argumentos rotos", () => {
  const r = validar("check_availability", '{"date":"mañana","time":"21:00","party_size":2,"tenant_id":"otro"}', { hoy: HOY });
  assert.equal(r.ok, true); assert.equal(r.sospechoso, true); assert.ok(!("tenant_id" in r.args));
  assert.equal(validar("check_availability", "no es json", { hoy: HOY }).ok, false);
  assert.equal(validar("notify_staff", { reason: "hackear" }).codigo, "MOTIVO_NO_VALIDO");
});

t("alérgenos: nombres del panel → códigos", () => {
  assert.equal(codigoAlergeno("Frutos de cáscara"), "frutos_de_cascara");
  assert.equal(codigoAlergeno("Lácteos"), "lacteos");
  assert.equal(codigoAlergeno("Trigo"), null);
  const usados = new Set(filas.carta.flatMap((p) => p.alergenos.map(codigoAlergeno)));
  assert.equal(usados.size, ALERGENOS.length, "la carta de Bomakafe cubre los 14");
});

t("conocimiento de Bomakafe", () => {
  const { texto, resumen } = construirConocimiento(filas);
  assert.equal(resumen.platos, 32); assert.equal(resumen.info, 19);
  assert.match(texto, /Cerrado: lunes/);
  assert.match(texto, /Croquetas de jamón ibérico · 9,50 € · alérgenos: gluten, lácteos, huevos/);
  assert.match(texto, /Pollo de corral al limón · 15,50 € · alérgenos: ninguno de los 14 declarado/);
  assert.doesNotMatch(texto.split("No disponibles hoy")[0], /Mejillones/);
});

t("herramientas: formatos Anthropic y Vapi", () => {
  assert.equal(paraAnthropic().length, 6);
  const v = paraVapi({ urlHerramientas: "https://w.example/vapi/tools", secreto: "s" });
  assert.equal(v.at(-1).type, "endCall");
  assert.equal(v[0].server.headers["x-vapi-secret"], "s");
  for (const h of paraAnthropic()) assert.equal(h.input_schema.additionalProperties, false);
});

t("asistente: topes, modelo y nada del cliente en el prompt", () => {
  const a = construirAsistente({ filas, urlWorker: "https://w.example/", secretoHerramientas: "s" });
  assert.equal(a.model.model, "claude-haiku-5-5");
  assert.equal(a.maxDurationSeconds, 300); assert.equal(a.silenceTimeoutSeconds, 20);
  assert.equal(a.artifactPlan.recordingEnabled, false);
  assert.equal(a.server.url, "https://w.example/vapi/eventos");
  assert.equal(a.model.tools[0].server.url, "https://w.example/vapi/tools");
  const plantillas = a.model.messages[0].content.match(/\{\{[^}]*\}\}/g);
  assert.deepEqual(plantillas, ['{{"now" | date: "%Y-%m-%d %H:%M (%A)", "Europe/Madrid"}}']);
  assert.ok(!JSON.stringify(a.clientMessages).includes("tool"));
  const p = cuerpoActualizacion({ filas, urlWorker: "https://w.example", secretoHerramientas: "s" });
  assert.deepEqual(Object.keys(p), ["model"]); assert.equal(p.model.provider, "anthropic");
  assert.throws(() => construirAsistente({ filas, urlWorker: "http://inseguro", secretoHerramientas: "s" }));
});

t("verificar: el asistente generado cumple los topes y detecta los defectos de Vapi", () => {
  const a = construirAsistente({ filas, urlWorker: "https://w.example", secretoHerramientas: "s" });
  assert.equal(revisarAsistente(a, "https://w.example/").ok, true);
  // Valores por defecto de Vapi (10 min, grabación activada, sin server): no pasa.
  const porDefecto = { ...a, maxDurationSeconds: 600, artifactPlan: { recordingEnabled: true }, server: undefined };
  const r = revisarAsistente(porDefecto, "https://w.example");
  assert.equal(r.ok, false);
  assert.deepEqual(r.filas.filter((f) => !f[2]).map((f) => f[0]), ["Duración máxima", "Grabación", "Server URL", "Secreto en Server URL"]);
  // Herramientas sin secreto o apuntando a otro sitio: no pasa.
  const otra = { ...a, model: { ...a.model, tools: a.model.tools.map((t) => (t.server ? { ...t, server: { url: "https://otro.example/vapi/tools" } } : t)) } };
  assert.equal(revisarAsistente(otra, "https://w.example").ok, false);
  assert.equal(revisarAsistente(a, "").ok, false);
});

t("prompt de texto sin plantillas de Vapi", () => {
  assert.doesNotMatch(promptTexto(filas, "viernes 18"), /\{\{/);
});

t("latencia: análisis de una llamada", () => {
  const ll = JSON.parse(fs.readFileSync(new URL("../agente-cira/ejemplo/llamada-ejemplo.json", import.meta.url)));
  const a = analizarLatencia(ll);
  assert.equal(a.resumen.turnLatency.mediana, 1350);
  assert.equal(a.turnos[1].endpointingLatency, null);
  assert.match(a.veredicto, /^CUMPLE/);
  assert.match(analizarLatencia({}).veredicto, /^SIN_DATOS/);
});

console.log(`\n${n} grupos de pruebas superados.`);
