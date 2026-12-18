/**
 * Guardian: el único sitio con estado del Worker.
 *
 * Un Durable Object con SQLite (el único tipo que permite Workers Free) y una
 * sola instancia global. Al ser un único hilo, cada operación es atómica sin
 * transacciones explícitas, que es justo lo que piden:
 *
 *   - las cuotas por IP y globales (contadores por ventana de tiempo);
 *   - los tickets de un solo uso para iniciar una llamada de voz: se emiten
 *     tras Turnstile y se consumen cuando Vapi avisa de que la llamada empieza;
 *   - el presupuesto de minutos de voz, repartido por días;
 *   - el «debounce» de la reescritura del prompt de Cira tras editar datos.
 *
 * La memoria de un Worker normal no sirve para nada de esto: cada instancia
 * tiene la suya y puede desaparecer en cualquier momento.
 */

import { DurableObject } from "cloudflare:workers";
import { idAleatorio } from "./jwt.js";
import { comprobarTope, registrarUso } from "../../agente-cira/index.js";

const DIA = 86400;
const ahoraSeg = () => Math.floor(Date.now() / 1000);
const mesDe = (seg) => new Date(seg * 1000).toISOString().slice(0, 7);
const diaDe = (seg) => new Date(seg * 1000).toISOString().slice(0, 10);


export class Guardian extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS cuotas (
        clave TEXT NOT NULL, ventana INTEGER NOT NULL, n INTEGER NOT NULL,
        expira INTEGER NOT NULL,
        PRIMARY KEY (clave, ventana)
      );
      CREATE TABLE IF NOT EXISTS tickets (
        id TEXT PRIMARY KEY, ip TEXT, creado INTEGER, caduca INTEGER,
        usado_en INTEGER, call_id TEXT
      );
      CREATE TABLE IF NOT EXISTS llamadas (
        call_id TEXT PRIMARY KEY, ticket TEXT, ip TEXT, inicio INTEGER,
        fin INTEGER, segundos INTEGER, control_url TEXT
      );
      CREATE TABLE IF NOT EXISTS estado (clave TEXT PRIMARY KEY, valor TEXT);
      CREATE TABLE IF NOT EXISTS conversaciones (
        id TEXT PRIMARY KEY, contadores TEXT NOT NULL, actualizada INTEGER NOT NULL
      );
    `);
  }

  // ---------- Cuotas ----------

  /**
   * Suma uno al contador de `clave` en la ventana actual y dice si se pasó.
   * Ventana fija: más simple que una deslizante y suficiente para frenar abuso.
   */
  consumir(clave, limite, ventanaSeg) {
    const ahora = ahoraSeg();
    const ventana = Math.floor(ahora / ventanaSeg);
    const fila = this.sql
      .exec(
        `INSERT INTO cuotas (clave, ventana, n, expira) VALUES (?, ?, 1, ?)
         ON CONFLICT (clave, ventana) DO UPDATE SET n = n + 1
         RETURNING n`,
        clave,
        ventana,
        (ventana + 1) * ventanaSeg
      )
      .one();
    if (fila.n > limite) {
      return { ok: false, reintentarEn: (ventana + 1) * ventanaSeg - ahora };
    }
    return { ok: true, restantes: limite - fila.n };
  }

  // ---------- Voz: presupuesto, tickets y llamadas ----------

  /**
   * Segundos ya gastados: hoy (de la tabla de llamadas) y en total desde el
   * principio (contador en `estado`, que no se borra al limpiar llamadas
   * antiguas: el crédito de Vapi es prepagado y no se renueva solo).
   */
  _gastado(ahora) {
    const inicioDia = Math.floor(ahora / DIA) * DIA;
    const hoy = this.sql
      .exec(`SELECT COALESCE(SUM(segundos), 0) AS s FROM llamadas WHERE inicio >= ? AND fin IS NOT NULL`, inicioDia)
      .one().s;
    const total = Number(this.sql.exec(`SELECT valor FROM estado WHERE clave = 'voz_segundos_total'`).toArray()[0]?.valor || 0);
    return { hoy, total };
  }

  /**
   * Llamadas «en vuelo»: tickets emitidos sin usar y llamadas sin cerrar. Las
   * que llevan más de la duración máxima (+2 min de margen) se dan por
   * terminadas aunque nunca llegara su informe final.
   */
  _enVuelo(ahora, segundosMax) {
    const tickets = this.sql
      .exec(`SELECT COUNT(*) AS n FROM tickets WHERE usado_en IS NULL AND caduca > ?`, ahora)
      .one().n;
    const llamadas = this.sql
      .exec(`SELECT COUNT(*) AS n FROM llamadas WHERE fin IS NULL AND inicio > ?`, ahora - segundosMax - 120)
      .one().n;
    return tickets + llamadas;
  }

  /**
   * Cuánta voz queda ahora. Dos topes: el crédito total (`minutosTotal`, lo
   * que hay cargado en Vapi menos un margen) y uno diario (`minutosDia`) para
   * que una tarde de abuso no se coma todo el crédito. Lo reservado por las
   * llamadas en vuelo cuenta como gastado a la duración máxima.
   */
  _cupoHoy(ahora, { minutosTotal, minutosDia, segundosMax }) {
    const g = this._gastado(ahora);
    const reservado = this._enVuelo(ahora, segundosMax) * segundosMax;
    const libreHoy = Math.max(0, Math.min(minutosDia * 60 - g.hoy, minutosTotal * 60 - g.total) - reservado);
    return { libreHoy, gastadoTotal: g.total };
  }

  estadoVoz(opciones) {
    const ahora = ahoraSeg();
    const cupo = this._cupoHoy(ahora, opciones);
    const enVuelo = this._enVuelo(ahora, opciones.segundosMax);
    return {
      disponible: cupo.libreHoy >= opciones.segundosMax && enVuelo < opciones.simultaneas,
      minutosLibresHoy: Math.floor(cupo.libreHoy / 60),
      minutosGastados: Math.round(cupo.gastadoTotal / 60),
      minutosTotal: opciones.minutosTotal,
      ocupado: enVuelo >= opciones.simultaneas,
    };
  }

  /**
   * Emite un ticket de un solo uso si hay cupo. Las comprobaciones van en
   * este orden porque cada una explica mejor al visitante qué pasa: primero su
   * propio límite, luego si la línea está ocupada, luego el presupuesto.
   */
  emitirTicket({ ip, ttlSeg, segundosMax, minutosTotal, minutosDia, simultaneas, porIpDia }) {
    const ahora = ahoraSeg();
    const claveIp = `voz:ip:${ip}`;
    const ventanaDia = Math.floor(ahora / DIA);
    const usadas = this.sql
      .exec(`SELECT n FROM cuotas WHERE clave = ? AND ventana = ?`, claveIp, ventanaDia)
      .toArray()[0]?.n || 0;
    if (usadas >= porIpDia) return { ok: false, motivo: "cuota_ip" };

    if (this._enVuelo(ahora, segundosMax) >= simultaneas) return { ok: false, motivo: "ocupado" };

    const cupo = this._cupoHoy(ahora, { minutosTotal, minutosDia, segundosMax });
    if (cupo.libreHoy < segundosMax) return { ok: false, motivo: "sin_presupuesto" };

    // Solo se descuenta del cupo de la IP cuando de verdad se le da un ticket.
    this.consumir(claveIp, Number.MAX_SAFE_INTEGER, DIA);
    const id = idAleatorio(18);
    this.sql.exec(
      `INSERT INTO tickets (id, ip, creado, caduca) VALUES (?, ?, ?, ?)`,
      id,
      ip,
      ahora,
      ahora + ttlSeg
    );
    return { ok: true, ticket: id, caduca: ahora + ttlSeg };
  }

  /**
   * Gasta el ticket al empezar la llamada. Es idempotente para la MISMA
   * llamada (Vapi puede repetir el aviso), pero un ticket ya usado por otra
   * llamada, caducado o inventado se rechaza: quien llama cuelga.
   */
  consumirTicket({ ticket, callId, controlUrl }) {
    const ahora = ahoraSeg();
    if (!ticket || !callId) return { ok: false, motivo: "sin_ticket" };
    const t = this.sql.exec(`SELECT * FROM tickets WHERE id = ?`, ticket).toArray()[0];
    if (!t) return { ok: false, motivo: "ticket_desconocido" };
    if (t.usado_en) {
      return t.call_id === callId ? { ok: true, repetido: true } : { ok: false, motivo: "ticket_usado" };
    }
    if (t.caduca <= ahora) return { ok: false, motivo: "ticket_caducado" };

    this.sql.exec(`UPDATE tickets SET usado_en = ?, call_id = ? WHERE id = ?`, ahora, callId, ticket);
    this.sql.exec(
      `INSERT INTO llamadas (call_id, ticket, ip, inicio, control_url) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (call_id) DO NOTHING`,
      callId,
      ticket,
      t.ip,
      ahora,
      controlUrl || null
    );
    return { ok: true };
  }

  /** ¿Esta llamada entró con ticket y sigue viva? Lo exige /vapi/tools. */
  llamadaActiva(callId, segundosMax) {
    if (!callId) return false;
    const fila = this.sql
      .exec(`SELECT inicio, fin FROM llamadas WHERE call_id = ?`, callId)
      .toArray()[0];
    if (!fila || fila.fin) return false;
    return fila.inicio > ahoraSeg() - segundosMax - 60;
  }

  /**
   * Cierra la llamada con su duración real (end-of-call-report). Una llamada
   * que nunca registró ticket también cuenta para el presupuesto: Vapi la ha
   * cobrado igual.
   */
  cerrarLlamada({ callId, segundos }) {
    if (!callId) return { ok: false };
    const s = Math.max(0, Math.ceil(Number(segundos) || 0));
    const ahora = ahoraSeg();
    // Al total solo se suma la diferencia, por si Vapi repite el informe final.
    const antes = this.sql.exec(`SELECT segundos FROM llamadas WHERE call_id = ?`, callId).toArray()[0]?.segundos || 0;
    if (s > antes) {
      this.sql.exec(
        `INSERT INTO estado (clave, valor) VALUES ('voz_segundos_total', ?)
         ON CONFLICT (clave) DO UPDATE SET valor = CAST(valor AS INTEGER) + ?`,
        String(s - antes),
        s - antes
      );
    }
    this.sql.exec(
      `INSERT INTO llamadas (call_id, inicio, fin, segundos) VALUES (?, ?, ?, ?)
       ON CONFLICT (call_id) DO UPDATE SET fin = excluded.fin, segundos = excluded.segundos`,
      callId,
      ahora - s,
      ahora,
      s
    );
    return { ok: true };
  }

  /** controlUrl de una llamada registrada, para colgarla desde las herramientas. */
  controlUrl(callId) {
    return this.sql.exec(`SELECT control_url FROM llamadas WHERE call_id = ?`, callId).toArray()[0]?.control_url || null;
  }

  // ---------- Topes por conversación (regla en agente-cira/limites.js) ----------

  /** Comprueba el tope de `nombre` en la conversación y, si cabe, cuenta el uso. */
  usarHerramienta(idConversacion, nombre) {
    const fila = this.sql.exec(`SELECT contadores FROM conversaciones WHERE id = ?`, idConversacion).toArray()[0];
    const contadores = fila ? JSON.parse(fila.contadores) : {};
    const r = comprobarTope(contadores, nombre);
    if (!r.ok) return r;
    this.sql.exec(
      `INSERT INTO conversaciones (id, contadores, actualizada) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET contadores = excluded.contadores, actualizada = excluded.actualizada`,
      idConversacion,
      JSON.stringify(registrarUso(contadores, nombre)),
      ahoraSeg()
    );
    return { ok: true };
  }

  // ---------- Reescritura diferida del prompt de Cira ----------

  /**
   * Tras editar carta, turnos o información del local, el prompt de Cira se
   * reescribe 30 s después de la ÚLTIMA edición, no en cada una: editar diez
   * platos seguidos no debe lanzar diez PATCH a Vapi.
   */
  async programarPrompt(retrasoMs = 30000) {
    await this.ctx.storage.setAlarm(Date.now() + retrasoMs);
    return { ok: true };
  }

  async alarm() {
    const { actualizarPromptCira } = await import("./conocimiento.js");
    try {
      await actualizarPromptCira(this.env);
    } catch (err) {
      console.error("[guardian] no se pudo actualizar el prompt de Cira:", err.message);
    }
  }

  // ---------- Mantenimiento ----------

  limpiar() {
    const ahora = ahoraSeg();
    this.sql.exec(`DELETE FROM tickets WHERE caduca < ?`, ahora - 2 * DIA);
    this.sql.exec(`DELETE FROM llamadas WHERE inicio < ?`, ahora - 70 * DIA);
    this.sql.exec(`DELETE FROM cuotas WHERE expira < ?`, ahora);
    this.sql.exec(`DELETE FROM conversaciones WHERE actualizada < ?`, ahora - DIA);
    return { ok: true, dia: diaDe(ahora), mes: mesDe(ahora) };
  }
}
