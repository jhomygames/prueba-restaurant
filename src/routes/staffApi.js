/**
 * API REST del panel de staff (la SPA servida en /).
 *
 * Supabase es la única base de datos. Todo el CRUD de mesas, reservas, carta y
 * la lectura de clientes pasa por aquí.
 *
 * OJO con las formas: el panel y el agente hablan distinto. El agente usa
 * `party_size`, `customer_name`; el panel usa `pax`, `customerName`, `seats`.
 * Por eso este fichero tiene sus PROPIOS traductores en vez de reutilizar los
 * de `repo/reservas`: son dos contratos distintos con el mismo dato, y
 * mezclarlos deja la pantalla en blanco sin decir por qué.
 *
 * MULTI-TENANT: el restaurante sale SIEMPRE del JWT (`req.restaurant.ctx`),
 * nunca de un parámetro de la petición. Es lo único que impide que el usuario
 * de un local lea o escriba en otro, porque en Supabase todos comparten tabla:
 * basta con olvidar el filtro una vez.
 */

const express = require("express");
const db = require("../services/supabaseClient");
const escribir = require("../services/repo/escribir");
const horario = require("../services/horario");
const { requireAuth } = require("./auth");

const router = express.Router();

const MESAS = "mesas";
const RESERVAS = "reservas";
const CLIENTES = "clientes";
const CARTA = "carta";
const PLANTAS = "plantas";
const DECORACIONES = "decoraciones";

const MESA_ESTADO_ES = {
  free: "Libre",
  reserved: "Reservada",
  occupied: "Ocupada",
  out_of_service: "Fuera de servicio",
};
const MESA_ESTADO_EN = Object.fromEntries(
  Object.entries(MESA_ESTADO_ES).map(([en, es]) => [es, en])
);

// En la base los estados van en inglés (los escribe n8n); el panel también.
const RES_ESTADOS = ["pending", "confirmed", "seated", "completed", "cancelled"];

router.use("/api", requireAuth);

function manejar(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error(`[staffApi] ${req.method} ${req.path}:`, err.message);
      res.status(500).json({ error: "internal_error", detail: err.message });
    }
  };
}

const ctxDe = (req) => req.restaurant.ctx;

/** Un id de otro restaurante no actualiza nada: para este usuario no existe. */
function siNoExiste(res, fila, error) {
  if (fila) return false;
  res.status(404).json({ error });
  return true;
}

// ---------- Traductores hacia el panel ----------

function aTabla(f) {
  return {
    id: String(f.id),
    name: f.nombre || "",
    seats: f.capacidad || 0,
    status: MESA_ESTADO_EN[f.estado] || "free",
    x: f.pos_x == null ? 50 : Number(f.pos_x),
    y: f.pos_y == null ? 50 : Number(f.pos_y),
    shape: f.forma || "square",
    // Vacío a propósito: el panel lo deduce de `shape` para las mesas de antes
    // de que existiera el catálogo de muebles.
    model: f.modelo || "",
    rotation: f.rotacion || 0,
    zone: f.zona || "Interior",
    floorId: f.planta_id == null ? null : String(f.planta_id),
  };
}

function aPlanta(f) {
  return { id: String(f.id), name: f.nombre || "", order: f.orden || 0 };
}

function aDecoracion(f) {
  return {
    id: String(f.id),
    name: f.nombre || "",
    type: f.tipo || "plant",
    x: f.pos_x == null ? 50 : Number(f.pos_x),
    y: f.pos_y == null ? 50 : Number(f.pos_y),
    width: f.ancho == null ? 40 : Number(f.ancho),
    height: f.alto == null ? 40 : Number(f.alto),
    rotation: f.rotacion || 0,
    plantModel: f.modelo_planta || undefined,
    floorId: f.planta_id == null ? null : String(f.planta_id),
  };
}

function aReserva(f) {
  const hora = String(f.hora || "").slice(0, 5);
  return {
    id: String(f.id),
    customerName: f.nombre || "",
    customerPhone: f.telefono || "",
    date: f.fecha || "",
    time: hora,
    pax: f.personas || 0,
    tableId: f.mesa_id ? String(f.mesa_id) : "",
    // Segunda mesa cuando el grupo no cabía en una y se fusionó con otra.
    // Vacío = reserva normal, de una sola mesa.
    secondaryTableId: f.mesa_id_secundaria ? String(f.mesa_id_secundaria) : "",
    status: RES_ESTADOS.includes(f.status) ? f.status : "confirmed",
    notes: f.notas || "",
    allergies: f.alergias || [],
    autoConfirmMessage: true,
    createdAt: f.created_at || "",
    seatedAt: f.sentada_at || undefined,
    customDurationMinutes: f.duracion_min || undefined,
    source: f.origen || f.canal || "panel",
    externalId: f.external_id || undefined,
    code: f.id_reserva || undefined,
    shift: f.turno || undefined,
    lopdAccepted: f.lopd_acepta === true,
  };
}

function aCliente(f) {
  return {
    id: String(f.id),
    phone: f.telefono || "",
    name: f.nombre || "",
    knownAllergies: f.alergenos_conocidos || [],
    preferences: f.preferencias || "",
    lastVisit: f.ultima_visita || "",
    visits: f.visitas || 0,
  };
}

function aPlato(f) {
  return {
    id: String(f.id),
    name: f.nombre || "",
    category: f.categoria || "",
    description: f.descripcion || "",
    price: f.precio == null ? null : Number(f.precio),
    allergens: f.alergenos || [],
    recommended: f.destacado === true,
    available: f.disponible !== false,
    order: f.orden || 0,
  };
}

// ---------- Mesas ----------

router.get("/api/tables", manejar(async (req, res) => {
  const filas = await db.listar(ctxDe(req), MESAS, { orden: "nombre.asc" });
  res.json(filas.map(aTabla));
}));

router.post("/api/tables", manejar(async (req, res) => {
  const b = req.body || {};
  const fila = await db.crear(ctxDe(req), MESAS, {
    nombre: b.name,
    capacidad: b.seats || 2,
    zona: b.zone || "Interior",
    estado: MESA_ESTADO_ES[b.status] || "Libre",
    pos_x: b.x ?? 50,
    pos_y: b.y ?? 50,
    forma: b.shape || "square",
    modelo: b.model || null,
    rotacion: b.rotation || 0,
    planta_id: b.floorId || null,
  });
  res.status(201).json(aTabla(fila));
}));

router.patch("/api/tables/:id", manejar(async (req, res) => {
  const b = req.body || {};
  const cambios = {};
  if (b.name !== undefined) cambios.nombre = b.name;
  if (b.seats !== undefined) cambios.capacidad = b.seats;
  if (b.zone !== undefined) cambios.zona = b.zone;
  if (b.status !== undefined) cambios.estado = MESA_ESTADO_ES[b.status] || "Libre";
  if (b.x !== undefined) cambios.pos_x = b.x;
  if (b.y !== undefined) cambios.pos_y = b.y;
  if (b.shape !== undefined) cambios.forma = b.shape;
  if (b.model !== undefined) cambios.modelo = b.model || null;
  if (b.rotation !== undefined) cambios.rotacion = b.rotation;
  if (b.floorId !== undefined) cambios.planta_id = b.floorId || null;

  const fila = await db.actualizar(ctxDe(req), MESAS, req.params.id, cambios);
  if (siNoExiste(res, fila, "mesa_no_encontrada")) return;
  res.json(aTabla(fila));
}));

router.delete("/api/tables/:id", manejar(async (req, res) => {
  const borrada = await db.borrar(ctxDe(req), MESAS, req.params.id);
  if (siNoExiste(res, borrada, "mesa_no_encontrada")) return;
  res.json({ ok: true });
}));

// ---------- Plantas del local ----------

router.get("/api/floors", manejar(async (req, res) => {
  const filas = await db.listar(ctxDe(req), PLANTAS, { orden: "orden.asc" });
  res.json(filas.map(aPlanta));
}));

router.post("/api/floors", manejar(async (req, res) => {
  const b = req.body || {};
  const nombre = String(b.name || "").trim();
  if (!nombre) return res.status(400).json({ error: "nombre_vacio" });

  const fila = await db.crear(ctxDe(req), PLANTAS, {
    nombre,
    orden: b.order ?? 0,
  });
  res.status(201).json(aPlanta(fila));
}));

router.patch("/api/floors/:id", manejar(async (req, res) => {
  const b = req.body || {};
  const cambios = {};
  if (b.name !== undefined) {
    const nombre = String(b.name).trim();
    if (!nombre) return res.status(400).json({ error: "nombre_vacio" });
    cambios.nombre = nombre;
  }
  if (b.order !== undefined) cambios.orden = b.order;

  const fila = await db.actualizar(ctxDe(req), PLANTAS, req.params.id, cambios);
  if (siNoExiste(res, fila, "planta_no_encontrada")) return;
  res.json(aPlanta(fila));
}));

/**
 * Borrar una planta no borra lo que hay encima.
 *
 * Sus mesas y decoraciones pasan a la primera planta que quede. Borrar un piso
 * por error y llevarse con él las mesas —con sus reservas colgando— sería un
 * destrozo desproporcionado para lo que parece un clic inocente.
 */
router.delete("/api/floors/:id", manejar(async (req, res) => {
  const ctx = ctxDe(req);
  const plantas = await db.listar(ctx, PLANTAS, { orden: "orden.asc" });
  if (plantas.length <= 1) {
    return res.status(400).json({ error: "ultima_planta" });
  }

  const destino = plantas.find((p) => String(p.id) !== String(req.params.id));
  const mudar = async (tabla) => {
    const filas = await db.listar(ctx, tabla, { filtros: { planta_id: req.params.id } });
    for (const f of filas) {
      await db.actualizar(ctx, tabla, f.id, { planta_id: destino.id });
    }
    return filas.length;
  };

  const mesas = await mudar(MESAS);
  const decoraciones = await mudar(DECORACIONES);
  await db.borrar(ctx, PLANTAS, req.params.id);

  res.json({ ok: true, movidas: { mesas, decoraciones }, destino: aPlanta(destino) });
}));

// ---------- Decoraciones del plano ----------

router.get("/api/decorations", manejar(async (req, res) => {
  const filas = await db.listar(ctxDe(req), DECORACIONES, { orden: "id.asc" });
  res.json(filas.map(aDecoracion));
}));

router.post("/api/decorations", manejar(async (req, res) => {
  const b = req.body || {};
  const fila = await db.crear(ctxDe(req), DECORACIONES, {
    nombre: b.name || "",
    tipo: b.type || "plant",
    pos_x: b.x ?? 50,
    pos_y: b.y ?? 50,
    ancho: b.width ?? 40,
    alto: b.height ?? 40,
    rotacion: b.rotation || 0,
    modelo_planta: b.plantModel || null,
    planta_id: b.floorId || null,
  });
  res.status(201).json(aDecoracion(fila));
}));

router.patch("/api/decorations/:id", manejar(async (req, res) => {
  const b = req.body || {};
  const cambios = {};
  if (b.name !== undefined) cambios.nombre = b.name;
  if (b.type !== undefined) cambios.tipo = b.type;
  if (b.x !== undefined) cambios.pos_x = b.x;
  if (b.y !== undefined) cambios.pos_y = b.y;
  if (b.width !== undefined) cambios.ancho = b.width;
  if (b.height !== undefined) cambios.alto = b.height;
  if (b.rotation !== undefined) cambios.rotacion = b.rotation;
  if (b.plantModel !== undefined) cambios.modelo_planta = b.plantModel || null;
  if (b.floorId !== undefined) cambios.planta_id = b.floorId || null;

  const fila = await db.actualizar(ctxDe(req), DECORACIONES, req.params.id, cambios);
  if (siNoExiste(res, fila, "decoracion_no_encontrada")) return;
  res.json(aDecoracion(fila));
}));

router.delete("/api/decorations/:id", manejar(async (req, res) => {
  const borrada = await db.borrar(ctxDe(req), DECORACIONES, req.params.id);
  if (siNoExiste(res, borrada, "decoracion_no_encontrada")) return;
  res.json({ ok: true });
}));

// ---------- Reservas ----------

router.get("/api/reservations", manejar(async (req, res) => {
  const { date } = req.query;
  // Sin fecha, de hoy en adelante: cargar el histórico entero cada vez que se
  // abre el panel no le sirve a nadie y se nota en la primera pantalla.
  const filtros = date
    ? { fecha: date }
    : { fecha: ["gte", new Date().toISOString().slice(0, 10)] };
  const filas = await db.listar(ctxDe(req), RESERVAS, { filtros, orden: "fecha.asc" });
  res.json(filas.map(aReserva));
}));

router.post("/api/reservations", manejar(async (req, res) => {
  const b = req.body || {};
  const r = await escribir.crearReserva(ctxDe(req), {
    fecha: b.date,
    hora: b.time,
    personas: b.pax,
    nombre: b.customerName,
    telefono: b.customerPhone || "",
    notas: b.notes || "",
    canal: "panel",
    lopd: b.lopdAccepted === true,
    // La mesa la elige una persona en el plano. Antes se descartaba aquí y el
    // backend repartía por su cuenta: se abría el modal desde la Mesa 3 y la
    // reserva podía acabar en la 1.
    mesaId: b.tableId || null,
    // Segunda mesa, si el grupo se fusiona con otra porque no cabe en una
    // sola. Solo tiene efecto si también viene `tableId`.
    mesaIdSecundaria: b.secondaryTableId || null,
    duracionMin: b.customDurationMinutes || null,
  });

  if (!r.creada) {
    // Al panel lo maneja una persona que está delante: se le dice qué pasa, no
    // un error genérico que la deje adivinando.
    const explicacion = {
      fuera_de_horario: horario.explicar(r.horario || {}),
      sin_mesa: "No queda ninguna mesa libre a esa hora.",
      mesa_ocupada: r.choca
        ? `Esa mesa ya la tiene ${r.choca} en ese horario.`
        : "Esa mesa ya está ocupada en ese horario.",
      mesa_no_encontrada: "Esa mesa ya no existe en el plano.",
      mesa_secundaria_ocupada: r.choca
        ? `La mesa con la que quieres fusionar ya la tiene ${r.choca} en ese horario.`
        : "La mesa con la que quieres fusionar ya está ocupada en ese horario.",
      mesa_secundaria_no_encontrada: "La mesa con la que quieres fusionar ya no existe en el plano.",
      capacidad_insuficiente: `La mesa ${r.mesa || ""} tiene ${r.capacidad ?? "?"} plazas y no llega para ${b.pax} personas. Fusiónala con otra mesa o elige una más grande.`,
      duplicada: "Ese cliente ya tiene una reserva ese mismo turno.",
      datos_incompletos: "Faltan datos para crear la reserva.",
    };
    return res.status(409).json({
      error: r.motivo,
      mensaje: explicacion[r.motivo] || "No se pudo crear la reserva.",
    });
  }

  const fila = await db.obtener(ctxDe(req), RESERVAS, r.reserva.id);
  res.status(201).json(aReserva(fila));
}));

/**
 * Campos cuyo cambio puede dejar la reserva en un sitio imposible: fuera de
 * horario, encima de otra, o sin capacidad. Solo si se toca alguno hay que
 * revalidar.
 */
const CAMPOS_DE_SITIO = ["date", "time", "pax", "tableId", "secondaryTableId", "customDurationMinutes"];

router.patch("/api/reservations/:id", manejar(async (req, res) => {
  const b = req.body || {};
  const cambios = {};

  // Antes aquí no se comprobaba nada: se podía editar una reserva y ponerla a
  // las tres de la madrugada, o encima de otra que ya tenía esa mesa.
  //
  // Cambiar SOLO el estado (sentar, completar, anular) se salta esta revisión a
  // propósito: sentar a un comensal que ya está en la puerta no puede fallar
  // porque el reloj diga que la cocina cerró.
  if (CAMPOS_DE_SITIO.some((c) => b[c] !== undefined)) {
    const actual = await db.obtener(ctxDe(req), RESERVAS, req.params.id);
    if (siNoExiste(res, actual, "reserva_no_encontrada")) return;

    const fecha = b.date !== undefined ? b.date : actual.fecha;
    const hora = b.time !== undefined ? b.time : String(actual.hora || "").slice(0, 5);
    const mesaId = b.tableId !== undefined ? b.tableId : actual.mesa_id;
    const mesaIdSecundaria = b.secondaryTableId !== undefined ? (b.secondaryTableId || null) : actual.mesa_id_secundaria;
    const pax = b.pax !== undefined ? b.pax : actual.personas;
    const duracion =
      b.customDurationMinutes !== undefined ? b.customDurationMinutes : actual.duracion_min;

    const apertura = await horario.comprobar(ctxDe(req), fecha, hora);
    if (!apertura.abierto) {
      return res.status(409).json({ error: "fuera_de_horario", mensaje: horario.explicar(apertura) });
    }
    // El turno se recalcula con la hora definitiva, no con la que traía.
    cambios.turno = apertura.turno || (await horario.turnoDe(ctxDe(req), fecha, hora));

    // «Mesa 4 + Mesa 4» no es una fusión. Antes ninguna rama lo cubría: la
    // secundaria antigua se conservaba y la principal pasaba a ser esa misma
    // mesa, así que la reserva acababa ocupando una sola mesa contada dos veces.
    if (mesaId && mesaIdSecundaria && String(mesaIdSecundaria) === String(mesaId)) {
      return res.status(409).json({
        error: "misma_mesa",
        mensaje: "La mesa principal y la que se une no pueden ser la misma.",
      });
    }

    if (mesaId) {
      const { libre, choca } = await escribir.mesaLibre(ctxDe(req), {
        fecha, hora, duracion, mesaId, excluirId: req.params.id,
      });
      if (!libre) {
        return res.status(409).json({
          error: "mesa_ocupada",
          mensaje: choca
            ? `Esa mesa ya la tiene ${choca} en ese horario.`
            : "Esa mesa ya está ocupada en ese horario.",
        });
      }

      if (mesaIdSecundaria && String(mesaIdSecundaria) !== String(mesaId)) {
        const seg = await escribir.mesaLibre(ctxDe(req), {
          fecha, hora, duracion, mesaId: mesaIdSecundaria, excluirId: req.params.id,
        });
        if (!seg.libre) {
          return res.status(409).json({
            error: "mesa_secundaria_ocupada",
            mensaje: seg.choca
              ? `La mesa con la que quieres fusionar ya la tiene ${seg.choca} en ese horario.`
              : "La mesa con la que quieres fusionar ya está ocupada en ese horario.",
          });
        }
        cambios.mesa_id_secundaria = mesaIdSecundaria;
      } else if (!mesaIdSecundaria) {
        // Sin segunda mesa: el mismo margen de "una silla más" que ya usa el
        // reparto automático. Antes esto no se comprobaba en absoluto — una
        // mesa se podía editar para cualquier número de personas sin aviso.
        const mesa = await db.obtener(ctxDe(req), MESAS, mesaId);
        if (mesa && pax > mesa.capacidad) {
          const hueco = pax - mesa.capacidad;
          if (hueco > 1) {
            return res.status(409).json({
              error: "capacidad_insuficiente",
              mensaje: `La mesa ${mesa.nombre} tiene ${mesa.capacidad} plazas y no llega para ${pax} personas. Fusiónala con otra mesa o elige una más grande.`,
            });
          }
        }
        cambios.mesa_id_secundaria = null;
      }
    }
  }

  if (b.customerName !== undefined) cambios.nombre = b.customerName;
  if (b.customerPhone !== undefined) cambios.telefono = b.customerPhone;
  if (b.date !== undefined) cambios.fecha = b.date;
  // El turno NO se calcula aquí: ya lo hizo la revisión de arriba con la fecha
  // definitiva. Antes se hacía con `b.date || "1970-01-01"`, así que editar solo
  // la hora resolvía el turno contra una fecha inventada.
  if (b.time !== undefined) cambios.hora = b.time;
  if (b.pax !== undefined) cambios.personas = b.pax;
  if (b.tableId !== undefined) cambios.mesa_id = b.tableId || null;
  if (b.status !== undefined) {
    cambios.status = RES_ESTADOS.includes(b.status) ? b.status : "confirmed";
  }
  if (b.notes !== undefined) cambios.notas = b.notes;
  if (b.allergies !== undefined) cambios.alergias = b.allergies;
  if (b.seatedAt !== undefined) cambios.sentada_at = b.seatedAt;
  if (b.customDurationMinutes !== undefined) cambios.duracion_min = b.customDurationMinutes;
  if (b.lopdAccepted !== undefined) cambios.lopd_acepta = Boolean(b.lopdAccepted);

  const fila = await db.actualizar(ctxDe(req), RESERVAS, req.params.id, cambios);
  if (siNoExiste(res, fila, "reserva_no_encontrada")) return;
  res.json(aReserva(fila));
}));

// ---------- Clientes ----------

router.get("/api/customers", manejar(async (req, res) => {
  const filas = await db.listar(ctxDe(req), CLIENTES, { orden: "nombre.asc" });
  res.json(filas.map(aCliente));
}));

// ---------- Carta ----------

router.get("/api/menu", manejar(async (req, res) => {
  // El panel ve también lo agotado, para poder reactivarlo.
  const filas = await db.listar(ctxDe(req), CARTA, { orden: "orden.asc" });
  res.json(filas.map(aPlato));
}));

router.post("/api/menu", manejar(async (req, res) => {
  const b = req.body || {};
  const fila = await db.crear(ctxDe(req), CARTA, {
    nombre: b.name,
    categoria: b.category || "",
    descripcion: b.description || "",
    precio: b.price ?? null,
    alergenos: b.allergens || [],
    destacado: b.recommended === true,
    disponible: b.available !== false,
    orden: b.order || 0,
  });
  res.status(201).json(aPlato(fila));
}));

router.patch("/api/menu/:id", manejar(async (req, res) => {
  const b = req.body || {};
  const cambios = {};
  if (b.name !== undefined) cambios.nombre = b.name;
  if (b.category !== undefined) cambios.categoria = b.category;
  if (b.description !== undefined) cambios.descripcion = b.description;
  if (b.price !== undefined) cambios.precio = b.price;
  if (b.allergens !== undefined) cambios.alergenos = b.allergens;
  if (b.recommended !== undefined) cambios.destacado = b.recommended;
  if (b.available !== undefined) cambios.disponible = b.available;
  if (b.order !== undefined) cambios.orden = b.order;

  const fila = await db.actualizar(ctxDe(req), CARTA, req.params.id, cambios);
  if (siNoExiste(res, fila, "plato_no_encontrado")) return;
  res.json(aPlato(fila));
}));

router.delete("/api/menu/:id", manejar(async (req, res) => {
  const borrado = await db.borrar(ctxDe(req), CARTA, req.params.id);
  if (siNoExiste(res, borrado, "plato_no_encontrado")) return;
  res.json({ ok: true });
}));

module.exports = router;
