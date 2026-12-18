/**
 * «Entrar como demo»: sustituye al login cuando el panel se publica como demo
 * pública (VITE_DEMO=1). El visitante pasa Turnstile y el Worker le da una
 * sesión de dos horas sobre el restaurante ficticio.
 */

import React, { useEffect, useRef, useState } from 'react';
import { LogIn } from 'lucide-react';
import * as api from '../api';
import { Session } from '../api';
import { Aviso } from './CiraMarca';
import { pintarTurnstile } from '../lib/turnstile';

export const DemoAcceso: React.FC<{ onLogin: (s: Session) => void }> = ({ onLogin }) => {
  const caja = useRef<HTMLDivElement>(null);
  const widget = useRef<ReturnType<typeof pintarTurnstile> | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (!caja.current) return;
    widget.current = pintarTurnstile(caja.current, 'sesion', setToken, setError);
    return () => widget.current?.quitar();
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
      widget.current?.reiniciar();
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
      {error && <Aviso tipo="error" titulo="No se pudo entrar">{error}</Aviso>}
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
