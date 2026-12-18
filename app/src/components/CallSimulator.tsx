/**
 * Chat de texto con Cira: el visitante hace de cliente y escribe.
 *
 * Usa `api.simTurno` (POST /api/sim/turno), que existe con el mismo contrato en
 * el Worker de la demo y en el Express local. Cira es el agente real: mismas
 * herramientas que la voz, y una reserva creada aquí aparece en el plano.
 *
 * Antes había un «cliente simulado» que también era Claude: costaba el doble
 * por conversación y el visitante solo miraba. Ahora prueba él, y gasta menos.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Send, X, Wrench, RotateCcw } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as api from '../api';
import { Aviso, CiraSimbolo } from './CiraMarca';

interface CallSimulatorProps {
  isOpen: boolean;
  onClose: () => void;
  restaurantName: string;
  /** Cira creó, cambió o anuló una reserva: refrescar el plano. */
  onReservationCreated: () => void;
  onAddNotification: (title: string, message: string, type: 'incoming_call') => void;
}

type Linea =
  | { tipo: 'cira' | 'tu'; texto: string }
  | { tipo: 'herramienta'; texto: string };

const ETIQUETAS: Record<string, string> = {
  check_availability: 'consultó la disponibilidad',
  create_reservation: 'registró la reserva',
  modify_reservation: 'cambió la reserva',
  cancel_reservation: 'anuló la reserva',
  find_reservation: 'buscó la reserva',
  notify_staff: 'avisó al encargado',
  transfer_to_human: 'avisó al encargado',
  get_menu_info: 'revisó la carta y los alérgenos',
  get_customer_memory: 'consultó la ficha del cliente',
};

const SUGERENCIAS = [
  'Quiero reservar mañana a las 21:00 para 4',
  '¿Qué platos tenéis sin gluten?',
  '¿A qué hora abrís el domingo?',
  'Somos 12 personas el sábado',
];

/** Mismo saludo que la voz (agente-cira/prompt.js, primerMensaje). Solo se muestra. */
const saludo = (local: string) =>
  `Hola, soy Cira, la recepcionista virtual de ${local}. Te aviso de que soy una inteligencia artificial y esto es una demo, así que no compartas datos reales. ¿En qué te ayudo?`;

const CAMBIAN_RESERVAS = new Set(['create_reservation', 'modify_reservation', 'cancel_reservation']);

function cambioHecho(h: api.TurnoSimulador['herramientas'][number]): boolean {
  const r = (h.resultado || {}) as Record<string, unknown>;
  return CAMBIAN_RESERVAS.has(h.nombre) && (r.created === true || r.modified === true || r.cancelled === true);
}

export const CallSimulator: React.FC<CallSimulatorProps> = ({
  isOpen,
  onClose,
  restaurantName,
  onReservationCreated,
  onAddNotification,
}) => {
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [conversacion, setConversacion] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fin, setFin] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLInputElement>(null);

  const reiniciar = () => {
    setLineas([{ tipo: 'cira', texto: saludo(restaurantName) }]);
    setConversacion([]);
    setTexto('');
    setError(null);
    setFin(false);
  };

  useEffect(() => {
    if (isOpen) {
      reiniciar();
      setTimeout(() => entrada.current?.focus(), 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: 'smooth' });
  }, [lineas, pensando]);

  const enviar = async (mensaje: string) => {
    const limpio = mensaje.trim().slice(0, 800);
    if (!limpio || pensando || fin) return;
    const nueva = [...conversacion, { role: 'user' as const, content: limpio }];
    setConversacion(nueva);
    setLineas((p) => [...p, { tipo: 'tu', texto: limpio }]);
    setTexto('');
    setError(null);
    setPensando(true);
    try {
      const r = await api.simTurno(nueva);
      const extra: Linea[] = r.herramientas.map((h) => ({
        tipo: 'herramienta',
        texto: `Cira ${ETIQUETAS[h.nombre] || `usó ${h.nombre}`}`,
      }));
      setLineas((p) => [...p, ...extra, { tipo: 'cira', texto: r.respuesta }]);
      setConversacion([...nueva, { role: 'assistant', content: r.respuesta }]);

      const cambios = r.herramientas.filter(cambioHecho);
      if (cambios.length) {
        onReservationCreated();
        const c = cambios.find((h) => h.nombre === 'create_reservation');
        if (c) {
          const a = (c.args || {}) as Record<string, unknown>;
          onAddNotification(
            'Reserva hecha por Cira',
            `${a.customer_name || 'Cliente'} · ${a.party_size || '?'} pax · ${a.date || ''} ${a.time || ''}. Creada desde el chat de texto.`,
            'incoming_call'
          );
        }
      }
      if (r.fin || nueva.length >= 29) setFin(true);
    } catch (err: any) {
      // El mensaje del backend ya viene en castellano (cuotas, presupuesto…).
      setError(err?.message === 'sesion_expirada' ? 'La sesión de la demo ha caducado.' : err?.message || 'Cira no ha podido responder.');
      // Se quita el último mensaje para poder reintentarlo.
      setConversacion(conversacion);
    } finally {
      setPensando(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cira-noche/60 backdrop-blur-sm">
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-cira-titulo"
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            className="w-full max-w-lg bg-brand-surface border border-brand-outline rounded-2xl overflow-hidden shadow-2xl flex flex-col h-[min(640px,90vh)]"
          >
            <div className="flex items-center justify-between p-4 border-b border-brand-outline bg-brand-surface-low">
              <div className="flex items-center gap-3">
                <CiraSimbolo className="w-8 h-8" />
                <div>
                  <h3 id="chat-cira-titulo" className="font-display leading-none text-2xl text-brand-text">
                    ESCRIBE A CIRA
                  </h3>
                  <p className="text-[11px] text-brand-muted">Haz de cliente. Mismo agente que la voz, por texto.</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={reiniciar} className="p-1.5 rounded-lg text-brand-muted hover:text-brand-text cursor-pointer" aria-label="Empezar de nuevo" title="Empezar de nuevo">
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button onClick={onClose} className="p-1.5 rounded-lg text-brand-muted hover:text-brand-text cursor-pointer" aria-label="Cerrar">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div ref={scroll} className="flex-1 overflow-y-auto p-4 space-y-3" aria-live="polite">
              {lineas.map((l, i) =>
                l.tipo === 'herramienta' ? (
                  <div key={i} className="flex justify-center">
                    <span className="flex items-center gap-1.5 bg-brand-surface-low border border-brand-outline text-brand-muted px-2.5 py-1 rounded-full text-[10px] font-mono">
                      <Wrench className="w-3 h-3 text-brand-primary" aria-hidden="true" />
                      {l.texto}
                    </span>
                  </div>
                ) : (
                  <div key={i} className={`flex ${l.tipo === 'tu' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-line ${
                        l.tipo === 'tu'
                          ? 'bg-brand-primary text-brand-surface rounded-br-none'
                          : 'bg-brand-surface-high border border-brand-outline text-brand-text rounded-bl-none'
                      }`}
                    >
                      <span className="sr-only">{l.tipo === 'tu' ? 'Tú: ' : 'Cira: '}</span>
                      {l.texto}
                    </div>
                  </div>
                )
              )}
              {pensando && (
                <div className="flex justify-start" role="status" aria-label="Cira está escribiendo">
                  <div className="px-4 py-3 rounded-2xl rounded-bl-none bg-brand-surface-high border border-brand-outline flex items-center gap-1">
                    <span className="w-1.5 h-1.5 bg-brand-primary rounded-full animate-bounce" />
                    <span className="w-1.5 h-1.5 bg-brand-primary rounded-full animate-bounce [animation-delay:0.2s]" />
                    <span className="w-1.5 h-1.5 bg-brand-primary rounded-full animate-bounce [animation-delay:0.4s]" />
                  </div>
                </div>
              )}
            </div>

            <div className="p-3 border-t border-brand-outline bg-brand-surface-low space-y-2">
              {error && <Aviso tipo="error" compacto titulo="No se pudo enviar">{error}</Aviso>}
              {fin && <Aviso tipo="info" compacto titulo="Conversación terminada">Empieza de nuevo para seguir probando.</Aviso>}
              {conversacion.length === 0 && !fin && (
                <div className="flex flex-wrap gap-1.5">
                  {SUGERENCIAS.map((s) => (
                    <button
                      key={s}
                      onClick={() => enviar(s)}
                      className="px-2.5 py-1 rounded-full border border-brand-outline text-[11px] text-brand-text-dim hover:bg-brand-surface-high cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  enviar(texto);
                }}
                className="flex gap-2"
              >
                <label htmlFor="chat-cira-entrada" className="sr-only">Tu mensaje</label>
                <input
                  id="chat-cira-entrada"
                  ref={entrada}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  maxLength={800}
                  disabled={pensando || fin}
                  placeholder="Escribe como si llamaras al restaurante…"
                  className="flex-1 bg-brand-surface border border-brand-outline rounded-xl px-3 py-2.5 text-xs text-brand-text focus:outline-none focus:border-brand-primary disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!texto.trim() || pensando || fin}
                  className="px-3.5 rounded-xl bg-brand-primary text-brand-surface disabled:opacity-50 cursor-pointer"
                  aria-label="Enviar"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
