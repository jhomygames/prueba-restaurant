import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

/**
 * Variables (ver app/.env.demo.example):
 *   VITE_BASE       ruta donde se publica el panel. En la demo, '/cira/' (vive
 *                   dentro de la web del dueño en Firebase Hosting).
 *   VITE_API_BASE   URL del backend si está en otro dominio (el Worker de
 *                   Cloudflare). Vacía = mismo origen.
 *   VITE_DEMO       '1' muestra «Entrar como demo» en vez del login.
 *   VITE_TURNSTILE_SITE_KEY  clave pública del widget de Turnstile.
 *   VITE_DEV_API    destino del proxy /api en `npm run dev` (por defecto el
 *                   Express local; para el Worker, http://127.0.0.1:8787).
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: env.VITE_BASE || '/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      proxy: {
        '/api': env.VITE_DEV_API || 'http://localhost:3000',
      },
    },
  };
});
