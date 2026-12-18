/**
 * Capturas del panel con datos de mentira, sin backend ni base de datos.
 *
 * Arranca Vite, intercepta todas las llamadas a /api con un restaurante
 * ficticio y hace fotos de cada vista en modo claro y oscuro. Sirve para
 * revisar la identidad visual sin depender de Supabase ni del Worker.
 *
 *   cd app && node scripts/capturas.mjs [carpeta_salida]
 *
 * Por defecto deja las imágenes en app/capturas/ (ignorada por git).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// Playwright puede estar instalado globalmente (fuera de app/node_modules):
// `require` lo encuentra por NODE_PATH, `import` no.
const { chromium } = createRequire(import.meta.url)('playwright');

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raizApp = path.resolve(aqui, '..');
const salida = path.resolve(process.argv[2] || path.join(raizApp, 'capturas'));
mkdirSync(salida, { recursive: true });

const PUERTO = 5199;
const HOY = '2026-12-18';
// 21:05 hora local: turno de cena, con mesas sentadas y reservas en tolerancia.
const AHORA = new Date(`${HOY}T21:05:00`);

// ---------- Datos ficticios ----------
const mesa = (id, name, seats, x, y, model, extra = {}) => ({
  id, name, seats, x, y, model, status: 'free', shape: 'square', rotation: 0, floorId: 'f1', ...extra,
});
const tables = [
  mesa('t1', 'Mesa 1', 2, 8, 12, 'cuadrada'),
  mesa('t2', 'Mesa 2', 4, 24, 12, 'redonda', { status: 'occupied' }),
  mesa('t3', 'Mesa 3', 4, 40, 12, 'cuadrada'),
  mesa('t4', 'Mesa 4', 6, 8, 38, 'rectangular'),
  mesa('t5', 'Mesa 5', 6, 30, 38, 'ovalada'),
  mesa('t6', 'Reservado', 6, 52, 34, 'reservado'),
  mesa('t7', 'Mesa 7', 10, 8, 66, 'corrida'),
  mesa('t8', 'Rincón', 6, 74, 6, 'rincon', { status: 'out_of_service' }),
  mesa('b1', 'T1', 1, 66, 62, 'taburete'),
  mesa('b2', 'T2', 1, 72, 62, 'taburete'),
  mesa('b3', 'T3', 1, 78, 62, 'taburete'),
  mesa('b4', 'T4', 1, 84, 62, 'taburete'),
  mesa('x1', 'Alta 1', 4, 40, 70, 'alta'),
  mesa('x2', 'Alta 2', 4, 52, 70, 'alta'),
];
const dec = (id, name, type, x, y, width, height, extra = {}) => ({
  id, name, type, x, y, width, height, rotation: 0, floorId: 'f1', ...extra,
});
const decorations = [
  dec('d1', 'Muro sala', 'wall', 2, 58, 340, 10),
  dec('d2', 'Muro barra', 'wall', 62, 2, 10, 220),
  dec('d3', 'Barra', 'bar_counter', 66, 74, 200, 34),
  dec('d4', 'Ficus', 'plant', 52, 6, 44, 44, { plantModel: 'rosette' }),
  dec('d5', 'Palmera', 'plant', 92, 40, 40, 40, { plantModel: 'radial' }),
  dec('d6', 'Helecho', 'plant', 30, 88, 36, 36, { plantModel: 'fern' }),
  dec('d7', 'Sofá espera', 'furniture', 70, 38, 120, 46),
];
const res = (id, tableId, customerName, time, pax, status, extra = {}) => ({
  id, tableId, customerName, time, pax, status, date: HOY, customerPhone: '+34600000000',
  notes: '', allergies: [], autoConfirmMessage: true, createdAt: `${HOY}T10:00:00`, source: 'voz', shift: 'cena', ...extra,
});
const reservations = [
  res('r1', 't1', 'Lucía Prieto', '21:00', 2, 'confirmed'),
  res('r2', 't3', 'Andrés Molina', '20:30', 4, 'seated', { seatedAt: `${HOY}T20:35:00`, customDurationMinutes: 90 }),
  res('r3', 't5', 'Grupo Valverde', '21:30', 6, 'confirmed', { allergies: ['gluten'] }),
  res('r4', 't5', 'Sara Núñez', '23:00', 4, 'confirmed'),
  res('r5', 't6', 'Marcos Ibáñez', '20:00', 5, 'seated', { seatedAt: `${HOY}T19:00:00`, customDurationMinutes: 120 }),
  res('r6', 'b2', 'Elena Ruiz', '21:15', 1, 'pending', { source: 'whatsapp' }),
  res('r7', 'x1', 'Pablo Ortega', '22:00', 3, 'confirmed'),
  res('r8', 't4', 'Comida empresa', '14:00', 6, 'completed', { shift: 'comida' }),
];
const customers = [
  { id: 'c1', phone: '+34600000001', name: 'Lucía Prieto', knownAllergies: ['frutos secos'], preferences: 'Terraza', lastVisit: '2026-11-30', visits: 6 },
  { id: 'c2', phone: '+34600000002', name: 'Andrés Molina', knownAllergies: [], preferences: '', lastVisit: '2026-12-02', visits: 2 },
  { id: 'c3', phone: '+34600000003', name: 'Grupo Valverde', knownAllergies: ['gluten'], preferences: 'Mesa grande', lastVisit: '2026-10-15', visits: 3 },
];
const plato = (id, name, category, price, allergens, extra = {}) => ({
  id, name, category, price, allergens, description: 'Plato de ejemplo del restaurante ficticio.', recommended: false, available: true, order: 0, ...extra,
});
const menu = [
  plato('m1', 'Croquetas de la casa', 'Entrantes', 9.5, ['gluten', 'leche', 'huevo'], { recommended: true }),
  plato('m2', 'Ensalada de temporada', 'Entrantes', 11, ['mostaza']),
  plato('m3', 'Arroz meloso de verduras', 'Principales', 16, ['apio']),
  plato('m4', 'Lubina a la brasa', 'Principales', 22, ['pescado'], { available: false }),
  plato('m5', 'Tarta de queso', 'Postres', 6.5, ['leche', 'huevo', 'gluten']),
];
const turnos = {
  duracionReservaMin: 120,
  turnos: [
    { id: 'tu1', nombre: 'comida', horaInicio: '13:00', horaFin: '15:30', dias: [1, 2, 3, 4, 5, 6, 7], activo: true },
    { id: 'tu2', nombre: 'cena', horaInicio: '20:00', horaFin: '23:00', dias: [1, 2, 3, 4, 5, 6], activo: true },
  ],
};
const settings = {
  nombre: 'Casa Olmo', slug: 'demo', googleReviewUrl: '', staffWhatsApp: '',
  voz: { configured: true, assistantId: 'demo-assistant', telefono: '', apiKeyPropia: false, apiKeyMasked: '' },
  whatsapp: { configured: false, accountSid: '', from: '', authTokenMasked: '', webhookUrl: '' },
};
const session = {
  user: { email: 'demo@cira.app', nombre: 'Demo', rol: 'admin' },
  restaurant: { slug: 'demo', nombre: 'Casa Olmo' },
};

const rutas = {
  'GET /api/auth/me': session,
  'GET /api/tables': tables,
  'GET /api/reservations': reservations,
  'GET /api/customers': customers,
  'GET /api/menu': menu,
  'GET /api/floors': [{ id: 'f1', name: 'Planta baja', order: 0 }],
  'GET /api/decorations': decorations,
  'GET /api/settings/turnos': turnos,
  'GET /api/settings': settings,
  'GET /api/settings/integration': { enabled: false, provider: '', webhookUrl: '', tokenMasked: '' },
};

// ---------- Vite ----------
function arrancarVite() {
  return new Promise((ok, mal) => {
    const vite = spawn(path.join(raizApp, 'node_modules/.bin/vite'), ['--port', String(PUERTO), '--strictPort'], {
      cwd: raizApp,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const t = setTimeout(() => mal(new Error('Vite no arrancó en 30 s')), 30000);
    vite.stdout.on('data', (d) => {
      if (String(d).includes('Local')) {
        clearTimeout(t);
        ok(vite);
      }
    });
    vite.stderr.on('data', (d) => process.stderr.write(d));
  });
}

async function prepararPagina(browser, { tema, logueado = true, ancho = 1440, alto = 900 }) {
  const ctx = await browser.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, locale: 'es-ES' });
  const page = await ctx.newPage();
  await page.clock.install({ time: AHORA });
  page.on('pageerror', (e) => console.error('  error en la página:', e.message));
  await page.addInitScript(
    ([t, log]) => {
      localStorage.setItem('cira_theme', t);
      localStorage.setItem('dinecontrol_theme', t);
      if (log) localStorage.setItem('dinecontrol_token', 'token-demo');
      else localStorage.removeItem('dinecontrol_token');
    },
    [tema, logueado]
  );
  await page.route('**/api/**', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const clave = `${req.method()} ${url.pathname}`;
    if (clave in rutas) return route.fulfill({ json: rutas[clave] });
    if (req.method() === 'POST' && url.pathname === '/api/auth/login') {
      return route.fulfill({ status: 401, json: { error: 'credenciales', mensaje: 'Email o contraseña incorrectos.' } });
    }
    return route.fulfill({ json: {} });
  });
  return { ctx, page };
}

async function foto(page, nombre) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(salida, `${nombre}.png`) });
  console.log('✓', nombre);
}

const vite = await arrancarVite();
const browser = await chromium.launch();
try {
  for (const tema of ['light', 'dark']) {
    // Login, y login con error (para ver el aviso con icono y texto).
    {
      const { ctx, page } = await prepararPagina(browser, { tema, logueado: false });
      await page.goto(`http://localhost:${PUERTO}/`);
      await page.waitForSelector('input[type="email"]');
      await foto(page, `${tema}-01-login`);
      await page.fill('input[type="email"]', 'demo@cira.app');
      await page.fill('input[type="password"]', 'mal');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
      await foto(page, `${tema}-02-login-error`);
      await ctx.close();
    }

    const { ctx, page } = await prepararPagina(browser, { tema });
    await page.goto(`http://localhost:${PUERTO}/`);
    await page.waitForSelector('#floor-plan-canvas');
    await page.waitForTimeout(800);
    // El aviso de «mesa liberada» tapa la cabecera: se cierra para la foto.
    const cerrar = page.locator('button[title="Cerrar el aviso"]');
    if (await cerrar.count()) await cerrar.click().catch(() => {});
    await foto(page, `${tema}-03-plano`);
    // Al pulsar una mesa se abre su ficha: foto de la ficha y de vuelta.
    await page.locator('#dom-table-t5').click();
    await foto(page, `${tema}-03b-ficha-mesa`);
    await page.keyboard.press('Escape');
    const cerrarFicha = page.locator('.fixed.inset-0 button').filter({ has: page.locator('svg.lucide-x') }).first();
    if (await page.locator('.fixed.inset-0.z-50').count()) await cerrarFicha.click().catch(() => {});
    await page.waitForTimeout(300);
    const plano = page.locator('#floor-plan-canvas');
    await plano.screenshot({ path: path.join(salida, `${tema}-04-plano-detalle.png`) });
    console.log('✓', `${tema}-04-plano-detalle`);

    // Pestañas: se buscan por su texto visible.
    for (const [texto, nombre] of [
      ['Agenda', '05-agenda'],
      ['Carta', '06-carta'],
      ['Clientes', '07-clientes'],
      ['Configuración', '08-configuracion'],
    ]) {
      const boton = page.locator('header button, nav button').filter({ hasText: texto }).first();
      if (await boton.count()) {
        await boton.click();
        await foto(page, `${tema}-${nombre}`);
      }
    }

    // Móvil
    await ctx.close();
    const movil = await prepararPagina(browser, { tema, ancho: 390, alto: 844 });
    await movil.page.goto(`http://localhost:${PUERTO}/`);
    await movil.page.waitForSelector('#floor-plan-canvas');
    const cerrarM = movil.page.locator('button[title="Cerrar el aviso"]');
    if (await cerrarM.count()) await cerrarM.click().catch(() => {});
    await foto(movil.page, `${tema}-09-movil`);
    await movil.page.locator('#floor-plan-canvas').scrollIntoViewIfNeeded();
    await foto(movil.page, `${tema}-10-movil-plano`);
    await movil.ctx.close();
  }
} finally {
  await browser.close();
  vite.kill();
}
console.log(`Capturas en ${salida}`);
process.exit(0);
