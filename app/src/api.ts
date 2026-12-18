/**
 * Capa de datos del panel: todo va contra la API del backend Express
 * (src/routes/staffApi.js), que a su vez lee/escribe en Supabase.
 * Supabase es la única base de datos: aquí no hay estado persistente local.
 */

import { Table, Reservation, Decoration } from './types';

export interface Customer {
  id: string;
  phone: string;
  name: string;
  knownAllergies: string[];
  preferences: string;
  lastVisit: string;
  visits: number;
}

export interface Dish {
  id: string;
  name: string;
  category: string;
  description: string;
  price: number | null;
  allergens: string[];
  recommended: boolean;
  available: boolean;
  order: number;
}

/** URL del backend si está en otro dominio (VITE_API_BASE). Vacía = mismo origen. */
export const API_BASE = String(import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');
/** Modo demo pública: «Entrar como demo» con Turnstile en vez de usuario y contraseña. */
export const ES_DEMO = import.meta.env.VITE_DEMO === '1';
export const TURNSTILE_SITE_KEY = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '');

// ---------- Sesión ----------

// Prefijo `cira:`: en la demo el panel comparte origen con el resto de la web
// del dueño, y su localStorage también.
const TOKEN_KEY = 'cira:token';

export interface Session {
  token: string;
  user: { email: string; nombre?: string; rol?: string };
  restaurant: { slug: string; nombre: string };
}

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

// Se dispara cuando el backend responde 401: App.tsx vuelve al login.
type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler = () => {};
export const setUnauthorizedHandler = (fn: UnauthorizedHandler) => {
  onUnauthorized = fn;
};

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) h['Authorization'] = `Bearer ${token}`;
  return h;
}

async function req<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(API_BASE + path, { headers: headers(), ...options });
  if (res.status === 401) {
    clearToken();
    onUnauthorized();
    throw new Error('sesion_expirada');
  }
  if (!res.ok) {
    // El cuerpo se conserva, no se aplasta contra un string. El backend explica
    // en castellano por qué no se pudo guardar ("Esa mesa ya la tiene Alberto en
    // ese horario") y esa frase tiene que llegar a quien está delante del panel,
    // no un "revisa la conexión" que además es mentira.
    const body = await res.json().catch(() => ({} as any));
    const err = new ApiError(
      body.mensaje || `API ${options.method || 'GET'} ${path} -> ${res.status}`
    );
    err.codigo = body.error;
    err.status = res.status;
    err.cuerpo = body;
    throw err;
  }
  return res.json();
}

/** Error de la API con el motivo del backend intacto. */
export class ApiError extends Error {
  codigo?: string;
  status?: number;
  /** Cuerpo completo: algunos errores traen más contexto (p. ej. `indice`). */
  cuerpo?: Record<string, unknown>;
}

// ---------- Autenticación ----------

export async function login(email: string, password: string): Promise<Session> {
  const res = await fetch(API_BASE + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const map: Record<string, string> = {
      credenciales_invalidas: 'Email o contraseña incorrectos.',
      demasiados_intentos: 'Demasiados intentos. Espera unos minutos.',
      restaurante_inactivo: 'Este restaurante está desactivado.',
      faltan_credenciales: 'Escribe tu email y tu contraseña.',
    };
    throw new Error(map[body.error] || 'No se pudo iniciar sesión.');
  }
  setToken(body.token);
  return body as Session;
}

/**
 * «Entrar como demo»: el Worker comprueba el token de Turnstile y devuelve una
 * sesión de dos horas para el restaurante ficticio.
 */
export async function loginDemo(turnstileToken: string): Promise<Session> {
  const res = await fetch(API_BASE + '/api/demo/sesion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ turnstileToken }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.mensaje || 'No se pudo entrar en la demo. Recarga la página.');
  setToken(body.token);
  return body as Session;
}

export const fetchMe = () =>
  req<{ user: any; restaurant: { slug: string; nombre: string } }>('/api/auth/me');

export const changePassword = (currentPassword: string, newPassword: string) =>
  req<{ ok: boolean }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });

// ---------- Mesas ----------

export const fetchTables = () => req<Table[]>('/api/tables');

export const createTable = (t: Omit<Table, 'id'>) =>
  req<Table>('/api/tables', { method: 'POST', body: JSON.stringify(t) });

export const updateTable = (id: string, patch: Partial<Table>) =>
  req<Table>(`/api/tables/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteTable = (id: string) =>
  req<{ deleted: boolean }>(`/api/tables/${id}`, { method: 'DELETE' });

// ---------- Plantas del local ----------

export interface Floor {
  id: string;
  name: string;
  order: number;
}

export const fetchFloors = () => req<Floor[]>('/api/floors');

export const createFloor = (name: string, order = 0) =>
  req<Floor>('/api/floors', { method: 'POST', body: JSON.stringify({ name, order }) });

export const updateFloor = (id: string, patch: Partial<Omit<Floor, 'id'>>) =>
  req<Floor>(`/api/floors/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });

/** Lo que hubiera encima pasa a otra planta; no se borra nada más. */
export const deleteFloor = (id: string) =>
  req<{ ok: boolean; movidas: { mesas: number; decoraciones: number }; destino: Floor }>(
    `/api/floors/${id}`,
    { method: 'DELETE' }
  );

// ---------- Decoraciones del plano ----------

export const fetchDecorations = () => req<Decoration[]>('/api/decorations');

export const createDecoration = (d: Omit<Decoration, 'id'>) =>
  req<Decoration>('/api/decorations', { method: 'POST', body: JSON.stringify(d) });

export const updateDecoration = (id: string, patch: Partial<Decoration>) =>
  req<Decoration>(`/api/decorations/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteDecoration = (id: string) =>
  req<{ ok: boolean }>(`/api/decorations/${id}`, { method: 'DELETE' });

// ---------- Reservas ----------

export const fetchReservations = () => req<Reservation[]>('/api/reservations');

export const createReservation = (r: Omit<Reservation, 'id' | 'createdAt'>) =>
  req<Reservation>('/api/reservations', { method: 'POST', body: JSON.stringify(r) });

export const updateReservation = (id: string, patch: Partial<Reservation>) =>
  req<Reservation>(`/api/reservations/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });

// ---------- Clientes ----------

export const fetchCustomers = () => req<Customer[]>('/api/customers');

// ---------- Carta / Menú ----------

export const fetchMenu = () => req<Dish[]>('/api/menu');

export const createDish = (d: Omit<Dish, 'id'>) =>
  req<Dish>('/api/menu', { method: 'POST', body: JSON.stringify(d) });

export const updateDish = (id: string, patch: Partial<Dish>) =>
  req<Dish>(`/api/menu/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteDish = (id: string) =>
  req<{ deleted: boolean }>(`/api/menu/${id}`, { method: 'DELETE' });

// ---------- Configuración del restaurante ----------

export interface RestaurantSettings {
  slug: string;
  nombre: string;
  googleReviewUrl: string;
  staffWhatsApp: string;
  voz: {
    configured: boolean;
    assistantId: string;
    telefono: string;
    apiKeyPropia: boolean;
    apiKeyMasked: string;
  };
}

export const fetchSettings = () => req<RestaurantSettings>('/api/settings');

export const saveSettings = (patch: Partial<Pick<RestaurantSettings, 'nombre' | 'googleReviewUrl' | 'staffWhatsApp'>>) =>
  req<RestaurantSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });

// ---------- Horario de servicio ----------

/**
 * Una franja de servicio. `dias` va de 1 (lunes) a 7 (domingo), como en la base;
 * OJO al pintarlo, porque `Date.getDay()` cuenta distinto (0 = domingo).
 *
 * `horaFin` es la ÚLTIMA HORA A LA QUE SE ADMITE UNA RESERVA, no la hora de
 * cierre de cocina.
 */
export interface Turno {
  id: string;
  nombre: 'comida' | 'cena';
  horaInicio: string; // HH:MM
  horaFin: string;    // HH:MM
  dias: number[];
  activo: boolean;
}

export interface ConfigHorario {
  duracionReservaMin: number;
  turnos: Turno[];
}

export const fetchTurnos = () => req<ConfigHorario>('/api/settings/turnos');

export const saveTurnos = (config: { duracionReservaMin: number; turnos: Omit<Turno, 'id'>[] }) =>
  req<ConfigHorario>('/api/settings/turnos', { method: 'PUT', body: JSON.stringify(config) });

export const saveVapiKey = (apiKey: string | null) =>
  req<RestaurantSettings>('/api/settings/vapi', { method: 'PUT', body: JSON.stringify({ apiKey }) });

/** Assistant de la cuenta de Vapi a la que pertenece una clave. */
export type VapiAssistant = { id: string; nombre: string; esElConfigurado: boolean };

/**
 * Prueba una clave SIN guardarla y devuelve los asistentes de esa cuenta.
 * Evita tener que pisar la clave buena para descubrir que la nueva no vale.
 */
export const probeVapiKey = (apiKey: string) =>
  req<{
    ok: boolean;
    forma: { longitud: number; pareceUuid: boolean };
    mensaje?: string;
    assistants?: VapiAssistant[];
    configuradoEstaEnLaCuenta?: boolean;
    error?: string;
    pista?: string;
  }>('/api/settings/vapi/probe', { method: 'POST', body: JSON.stringify({ apiKey }) });

/** Apunta el local a un assistant ya existente en su cuenta de Vapi. */
export const setVapiAssistant = (assistantId: string, apiKey?: string) =>
  req<RestaurantSettings>('/api/settings/vapi', {
    method: 'PUT',
    body: JSON.stringify(apiKey ? { assistantId, apiKey } : { assistantId }),
  });

export const provisionVapi = () =>
  req<RestaurantSettings & { aviso: string | null }>('/api/settings/vapi/provision', { method: 'POST' });

export const syncVapiPrompt = () =>
  req<{ ok: boolean }>('/api/settings/vapi/sync-prompt', { method: 'POST' });

export const testVapi = () =>
  req<{ ok: boolean; nombre?: string; modelo?: string; voz?: string; error?: string }>(
    '/api/settings/vapi/test',
    { method: 'POST' }
  );

// Persistencia con debounce para el drag del plano: agrupa los updates de una
// misma mesa y solo envía el último cuando el usuario deja de moverla.
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function updateTableDebounced(table: Table, delayMs = 700): void {
  const prev = pendingTimers.get(table.id);
  if (prev) clearTimeout(prev);
  pendingTimers.set(
    table.id,
    setTimeout(() => {
      pendingTimers.delete(table.id);
      const { id, ...fields } = table;
      updateTable(id, fields).catch((err) => console.error('updateTable failed:', err));
    }, delayMs)
  );
}

/** Igual que el de mesas: arrastrar una decoración dispara un update por píxel. */
export function updateDecorationDebounced(dec: Decoration, delayMs = 700): void {
  const clave = `dec-${dec.id}`;
  const prev = pendingTimers.get(clave);
  if (prev) clearTimeout(prev);
  pendingTimers.set(
    clave,
    setTimeout(() => {
      pendingTimers.delete(clave);
      const { id, ...fields } = dec;
      updateDecoration(id, fields).catch((err) =>
        console.error('updateDecoration failed:', err)
      );
    }, delayMs)
  );
}

// ---------- Demo: voz, simulador, bandeja e información del local ----------

export interface EstadoVoz {
  disponible: boolean;
  motivo: 'voz_no_configurada' | 'ocupado' | 'sin_presupuesto' | null;
  minutosLibresHoy?: number;
  /** Tope total = crédito cargado en Vapi (no se recarga). */
  minutosGastados?: number;
  minutosTotal?: number;
}

/** ¿Se puede llamar ahora? Si no, la página enseña el vídeo grabado. */
export async function estadoVoz(): Promise<EstadoVoz> {
  const res = await fetch(API_BASE + '/api/voz/estado');
  return res.json();
}

export interface InicioVoz {
  token: string;        // JWT público de Vapi: caduca en 2 min, solo para Cira y este origen
  assistantId: string;
  ticket: string;       // de un solo uso: va en variableValues.ticket al iniciar
  segundosMax: number;
}

/**
 * Pide permiso para una llamada web. Uso con el SDK web de Vapi:
 *   const v = await iniciarVoz(tokenTurnstile);
 *   const vapi = new Vapi(v.token);
 *   vapi.start(v.assistantId, { variableValues: { ticket: v.ticket } });
 */
export async function iniciarVoz(turnstileToken: string): Promise<InicioVoz> {
  const res = await fetch(API_BASE + '/api/voz/iniciar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ turnstileToken }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new ApiError(body.mensaje || 'No se pudo iniciar la llamada.');
    err.codigo = body.error;
    err.status = res.status;
    throw err;
  }
  return body;
}

export interface TurnoSimulador {
  respuesta: string;
  herramientas: { nombre: string; args: unknown; resultado: unknown }[];
  fin?: boolean;
}

/** Un turno de Cira por texto (simular llamada y WhatsApp simulado). */
export const simTurno = (mensajes: { role: 'user' | 'assistant'; content: string }[]) =>
  req<TurnoSimulador>('/api/sim/turno', { method: 'POST', body: JSON.stringify({ mensajes }) });

export interface MensajeSimulado {
  id: string;
  type: 'confirmacion' | 'modificacion' | 'cancelacion' | 'recordatorio_24h' | 'recordatorio_1h' | 'resena' | 'aviso_encargado';
  to: string;
  body: string;
  data: unknown;
  createdAt: string;
}

/** Bandeja de «mensajes que se habrían enviado». */
export const fetchMensajes = () => req<MensajeSimulado[]>('/api/mensajes');

export interface InfoLocal {
  id: string;
  key: string;
  question: string;
  answer: string;
  order: number;
}

export const fetchInfoLocal = () => req<InfoLocal[]>('/api/info-local');
export const createInfoLocal = (i: Omit<InfoLocal, 'id' | 'key'> & { key?: string }) =>
  req<InfoLocal>('/api/info-local', { method: 'POST', body: JSON.stringify(i) });
export const updateInfoLocal = (id: string, patch: Partial<Omit<InfoLocal, 'id'>>) =>
  req<InfoLocal>(`/api/info-local/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
export const deleteInfoLocal = (id: string) =>
  req<{ ok: boolean }>(`/api/info-local/${id}`, { method: 'DELETE' });
