/**
 * Carga y uso del widget de Cloudflare Turnstile (anti-bots).
 *
 * Lo comparten «Entrar como demo» (acción `sesion`) y la llamada web (acción
 * `voz`). Cada token vale una sola vez y el Worker comprueba la acción, así
 * que un token de la sesión no sirve para abrir una llamada.
 */

import * as api from '../api';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export function cargarTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const previo = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    const s = previo || document.createElement('script');
    s.addEventListener('load', () => resolve());
    s.addEventListener('error', () => reject(new Error('turnstile')));
    if (!previo) {
      s.src = SCRIPT;
      s.async = true;
      document.head.appendChild(s);
    }
  });
}

export const ERROR_TURNSTILE = 'No se pudo cargar la comprobación anti-bots. Recarga la página.';

/**
 * Pinta el widget en `caja` y devuelve una función para quitarlo.
 * `alToken(null)` cuando el token caduca.
 */
export function pintarTurnstile(
  caja: HTMLElement,
  accion: 'sesion' | 'voz',
  alToken: (t: string | null) => void,
  alError: (mensaje: string) => void
): { reiniciar: () => void; quitar: () => void } {
  let id: string | null = null;
  let vivo = true;
  cargarTurnstile()
    .then(() => {
      if (!vivo || !window.turnstile) return;
      id = window.turnstile.render(caja, {
        sitekey: api.TURNSTILE_SITE_KEY,
        action: accion,
        language: 'es',
        callback: (t: string) => alToken(t),
        'expired-callback': () => alToken(null),
        'error-callback': () => alError(ERROR_TURNSTILE),
      });
    })
    .catch(() => alError(ERROR_TURNSTILE));
  return {
    reiniciar: () => {
      alToken(null);
      if (id && window.turnstile) window.turnstile.reset(id);
    },
    quitar: () => {
      vivo = false;
      if (id && window.turnstile) window.turnstile.remove(id);
    },
  };
}
