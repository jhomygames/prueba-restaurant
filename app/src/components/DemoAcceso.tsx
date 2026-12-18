/**
 * «Entrar como demo»: sustituye al login cuando el panel se publica como demo
 * pública (VITE_DEMO=1). El visitante pasa Turnstile y el Worker le da una
 * sesión de dos horas sobre el restaurante ficticio.
 *
 * El aspecto definitivo lo da la fase 4 (identidad Cira); aquí solo está la
 * lógica: cargar el widget, recoger el token y pedir la sesión.
 */

import React, { useEffect, useRef, useState } from 'react';
import { LogIn, AlertCircle } from 'lucide-react';
import * as api from '../api';
import { Session } from '../api';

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

function cargarTurnstile(): Promise<void> {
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

export const DemoAcceso: React.FC<{ onLogin: (s: Session) => void }> = ({ onLogin }) => {
  const caja = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    let vivo = true;
    cargarTurnstile()
      .then(() => {
        if (!vivo || !caja.current || !window.turnstile) return;
        widget.current = window.turnstile.render(caja.current, {
          sitekey: api.TURNSTILE_SITE_KEY,
          action: 'sesion',
          language: 'es',
          callback: (t: string) => setToken(t),
          'expired-callback': () => setToken(null),
          'error-callback': () => setError('No se pudo cargar la comprobación anti-bots. Recarga la página.'),
        });
      })
      .catch(() => setError('No se pudo cargar la comprobación anti-bots. Recarga la página.'));
    return () => {
      vivo = false;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
    };
  }, []);

  const entrar = async () => {
    if (!token || cargando) return;
    setCargando(true);
    setError(null);
    try {
      onLogin(await api.loginDemo(token));
    } catch (err: any) {
      setError(err.message);
      // Cada token de Turnstile vale una sola vez: hay que pedir otro.
      setToken(null);
      if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-brand-muted leading-relaxed">
        Esto es una demo con un restaurante ficticio. Los datos se reinician cada noche y no
        se envía ningún mensaje real.
      </p>
      <div ref={caja} className="min-h-[65px] flex justify-center" />
      {error && (
        <div role="alert" className="flex items-start gap-2 border rounded-lg p-2.5 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Error: {error}</span>
        </div>
      )}
      <button
        type="button"
        onClick={entrar}
        disabled={!token || cargando}
        className="w-full flex items-center justify-center gap-2 py-2.5 bg-brand-primary text-brand-surface font-sans font-bold text-xs rounded-xl hover:bg-brand-primary/90 disabled:opacity-60 transition-colors cursor-pointer"
      >
        <LogIn className="w-4 h-4" aria-hidden="true" />
        {cargando ? 'Entrando…' : 'Entrar como demo'}
      </button>
    </div>
  );
};
