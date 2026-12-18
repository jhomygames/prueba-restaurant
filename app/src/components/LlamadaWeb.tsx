/**
 * Llamada web con Cira (solo en la demo pública, VITE_DEMO=1).
 *
 * Orden obligatorio, por privacidad y por coste:
 *   1. ¿Queda presupuesto de voz? Si no, se enseña el vídeo grabado.
 *   2. Aviso de privacidad y casilla de consentimiento. Hasta marcarla no se
 *      carga Turnstile ni el SDK de Vapi, y el navegador no pide el micrófono.
 *   3. Turnstile (acción `voz`) → el Worker da un JWT de 2 min y un ticket de
 *      un solo uso → el SDK web de Vapi abre la llamada.
 *
 * El SDK de Vapi (y Daily, su WebRTC) se cargan con import() solo al llamar:
 * no pesan en el panel de quien no llama.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Phone, ShieldCheck, X, Video, MessageSquare } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as api from '../api';
import { Aviso, CiraSimbolo } from './CiraMarca';
import { pintarTurnstile } from '../lib/turnstile';

type Fase = 'comprobando' | 'sin_voz' | 'aviso' | 'conectando' | 'en_llamada' | 'terminada';

interface Linea {
  quien: 'cira' | 'tu';
  texto: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Tras colgar: refrescar el plano por si Cira creó o cambió una reserva. */
  onTerminada: () => void;
  /** Abrir el simulador de texto como alternativa. */
  onAbrirTexto: () => void;
}

/** Vídeo de respaldo (YouTube sin listar o fichero en R2). Nunca en Firebase. */
const VIDEO_URL = String(import.meta.env.VITE_VIDEO_URL || '');

function urlIncrustable(url: string): string | null {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0` : null;
}

const MOTIVOS_SIN_VOZ: Record<string, string> = {
  voz_no_configurada: 'La llamada de voz no está activa ahora mismo.',
  ocupado: 'Cira está atendiendo otra llamada. Prueba en un par de minutos.',
  sin_presupuesto: 'Se han agotado los minutos de voz de la demo por ahora.',
};

function errorDeMicrofono(err: any): string | null {
  const n = String(err?.name || err?.error?.name || err?.errorMsg || err?.message || '');
  if (/NotAllowed|Permission|denied/i.test(n)) {
    return 'El navegador no ha dado permiso para usar el micrófono. Actívalo en el candado de la barra de direcciones y vuelve a intentarlo.';
  }
  if (/NotFound|no.*device/i.test(n)) return 'No encontramos ningún micrófono en este dispositivo.';
  return null;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export const LlamadaWeb: React.FC<Props> = ({ isOpen, onClose, onTerminada, onAbrirTexto }) => {
  const [fase, setFase] = useState<Fase>('comprobando');
  const [motivo, setMotivo] = useState<string | null>(null);
  const [consiento, setConsiento] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [restante, setRestante] = useState(0);
  const [silenciado, setSilenciado] = useState(false);
  const [hablaCira, setHablaCira] = useState(false);

  const caja = useRef<HTMLDivElement>(null);
  const widget = useRef<ReturnType<typeof pintarTurnstile> | null>(null);
  const vapiRef = useRef<any>(null);
  const reloj = useRef<number | null>(null);
  const scroll = useRef<HTMLDivElement>(null);

  // Al abrir: ¿hay voz hoy?
  useEffect(() => {
    if (!isOpen) return;
    setFase('comprobando');
    setConsiento(false);
    setToken(null);
    setError(null);
    setLineas([]);
    setSilenciado(false);
    let vivo = true;
    api
      .estadoVoz()
      .then((e) => {
        if (!vivo) return;
        if (e.disponible) setFase('aviso');
        else {
          setMotivo(e.motivo);
          setFase('sin_voz');
        }
      })
      .catch(() => {
        if (!vivo) return;
        setMotivo(null);
        setFase('sin_voz');
      });
    return () => {
      vivo = false;
    };
  }, [isOpen]);

  // Turnstile solo cuando ya hay consentimiento.
  useEffect(() => {
    if (fase !== 'aviso' || !consiento || !caja.current) return;
    widget.current = pintarTurnstile(caja.current, 'voz', setToken, setError);
    return () => {
      widget.current?.quitar();
      widget.current = null;
    };
  }, [fase, consiento]);

  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: 'smooth' });
  }, [lineas]);

  // Al cerrar el modal o desmontar: colgar siempre.
  useEffect(() => {
    if (!isOpen) colgar(false);
    return () => colgar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  function pararReloj() {
    if (reloj.current) window.clearInterval(reloj.current);
    reloj.current = null;
  }

  function colgar(avisar = true) {
    pararReloj();
    const v = vapiRef.current;
    vapiRef.current = null;
    if (v) {
      v.stop().catch(() => {});
      if (avisar) {
        setFase('terminada');
        onTerminada();
      }
    }
  }

  async function llamar() {
    if (!token) return;
    setError(null);
    setFase('conectando');
    try {
      const inicio = await api.iniciarVoz(token);
      const { default: Vapi } = await import('@vapi-ai/web');
      const vapi = new Vapi(inicio.token);
      vapiRef.current = vapi;

      vapi.on('call-start', () => {
        setFase('en_llamada');
        setRestante(inicio.segundosMax);
        pararReloj();
        reloj.current = window.setInterval(() => {
          setRestante((s) => {
            if (s <= 1) {
              colgar();
              return 0;
            }
            return s - 1;
          });
        }, 1000);
      });
      vapi.on('speech-start', () => setHablaCira(true));
      vapi.on('speech-end', () => setHablaCira(false));
      vapi.on('message', (m: any) => {
        if (m?.type === 'transcript' && m.transcriptType === 'final' && m.transcript) {
          setLineas((prev) => [...prev, { quien: m.role === 'assistant' ? 'cira' : 'tu', texto: m.transcript }]);
        }
      });
      vapi.on('call-end', () => {
        if (vapiRef.current === vapi) {
          vapiRef.current = null;
          pararReloj();
          setFase('terminada');
          onTerminada();
        }
      });
      vapi.on('error', (e: any) => {
        setError(errorDeMicrofono(e) || 'Se ha cortado la llamada. Puedes volver a intentarlo o usar el chat de texto.');
        colgar();
      });

      // El ticket de un solo uso lo consume el Worker al empezar la llamada:
      // sin él, el Worker cuelga.
      await vapi.start(inicio.assistantId, { variableValues: { ticket: inicio.ticket } });
    } catch (err: any) {
      vapiRef.current = null;
      setError(errorDeMicrofono(err) || err?.message || 'No se pudo iniciar la llamada.');
      // El token de Turnstile ya se gastó: hace falta otro.
      setFase('aviso');
      setToken(null);
    }
  }

  function silenciar() {
    const v = vapiRef.current;
    if (!v) return;
    v.setMuted(!silenciado);
    setSilenciado(!silenciado);
  }

  const incrustado = VIDEO_URL ? urlIncrustable(VIDEO_URL) : null;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cira-noche/60 backdrop-blur-sm">
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="llamada-titulo"
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            className="w-full max-w-lg bg-brand-surface border border-brand-outline rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
          >
            <div className="flex items-center justify-between p-4 border-b border-brand-outline bg-brand-surface-low">
              <div className="flex items-center gap-3">
                <CiraSimbolo className="w-8 h-8" />
                <div>
                  <h3 id="llamada-titulo" className="font-display leading-none text-2xl text-brand-text">
                    HABLA CON CIRA
                  </h3>
                  <p className="text-[11px] text-brand-muted">Llamada de voz desde el navegador · demo</p>
                </div>
              </div>
              <button
                onClick={() => {
                  colgar();
                  onClose();
                }}
                className="p-1.5 rounded-lg text-brand-muted hover:text-brand-text cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {fase === 'comprobando' && <p className="text-sm text-brand-muted">Comprobando si Cira está libre…</p>}

              {fase === 'sin_voz' && (
                <div className="space-y-4">
                  <Aviso tipo="info" titulo="Ahora no se puede llamar">
                    {(motivo && MOTIVOS_SIN_VOZ[motivo]) || 'La llamada de voz no está disponible ahora mismo.'}
                  </Aviso>
                  {VIDEO_URL ? (
                    <div className="space-y-2">
                      <p className="text-xs text-brand-muted flex items-center gap-1.5">
                        <Video className="w-4 h-4" aria-hidden="true" /> Mira una llamada real grabada con Cira:
                      </p>
                      {incrustado ? (
                        <iframe
                          src={incrustado}
                          title="Vídeo de una llamada con Cira"
                          className="w-full aspect-video rounded-xl border border-brand-outline"
                          allow="encrypted-media; picture-in-picture"
                          allowFullScreen
                        />
                      ) : (
                        <video src={VIDEO_URL} controls preload="none" className="w-full rounded-xl border border-brand-outline" />
                      )}
                    </div>
                  ) : null}
                  <BotonTexto onClick={onAbrirTexto} />
                </div>
              )}

              {fase === 'aviso' && (
                <div className="space-y-4">
                  <div className="bg-brand-surface-low border border-brand-outline rounded-xl p-4 space-y-2 text-xs text-brand-text leading-relaxed">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <ShieldCheck className="w-4 h-4 text-brand-success" aria-hidden="true" /> Antes de abrir el micrófono
                    </p>
                    <ul className="list-disc pl-5 space-y-1 text-brand-text-dim">
                      <li>Vas a hablar con una <strong>inteligencia artificial</strong>, no con una persona.</li>
                      <li>
                        Tu voz se envía a <strong>Vapi</strong> y a sus proveedores (Daily para el audio, Deepgram para
                        transcribir, ElevenLabs para la voz de Cira) y el texto a <strong>Anthropic</strong> (Claude), que
                        decide qué responder.
                      </li>
                      <li>
                        El audio <strong>no se graba</strong>. La transcripción puede quedar en el registro de llamadas de
                        Vapi durante un tiempo limitado y se borra periódicamente.
                      </li>
                      <li>
                        Es un restaurante <strong>ficticio</strong>: no digas tu nombre completo, tu teléfono ni datos de
                        salud reales. Las reservas se borran cada noche.
                      </li>
                      <li>La llamada dura como máximo 5 minutos. Puedes colgar cuando quieras.</li>
                    </ul>
                  </div>

                  <label className="flex items-start gap-2 text-xs text-brand-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consiento}
                      onChange={(e) => setConsiento(e.target.checked)}
                      className="mt-0.5 accent-[var(--color-brand-primary)]"
                    />
                    <span>He leído el aviso y acepto que mi voz se procese así para probar la demo.</span>
                  </label>

                  {consiento && <div ref={caja} className="min-h-[65px] flex justify-center" />}

                  {error && <Aviso tipo="error" titulo="No se pudo llamar">{error}</Aviso>}

                  <button
                    onClick={llamar}
                    disabled={!consiento || !token}
                    className="w-full flex items-center justify-center gap-2 py-3 bg-brand-primary text-brand-surface font-sans font-bold text-sm rounded-xl hover:bg-brand-primary/90 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Phone className="w-4 h-4" aria-hidden="true" /> Llamar a Cira
                  </button>
                  <BotonTexto onClick={onAbrirTexto} />
                </div>
              )}

              {fase === 'conectando' && (
                <p className="text-sm text-brand-muted">Conectando… El navegador te pedirá permiso para usar el micrófono.</p>
              )}

              {fase === 'en_llamada' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-xs text-brand-success font-semibold" role="status">
                      <span className={`w-2.5 h-2.5 rounded-full bg-brand-success ${hablaCira ? 'animate-pulse' : ''}`} />
                      {hablaCira ? 'Cira está hablando' : 'Te escucha'}
                    </span>
                    <span className="font-display text-2xl tabular-nums text-brand-text" aria-label="Tiempo restante">
                      {mmss(restante)}
                    </span>
                  </div>
                  <div ref={scroll} className="h-56 overflow-y-auto bg-brand-surface-low border border-brand-outline rounded-xl p-3 space-y-2" aria-live="polite">
                    {lineas.length === 0 && <p className="text-xs text-brand-muted">Aquí aparecerá la transcripción.</p>}
                    {lineas.map((l, i) => (
                      <p key={i} className={`text-xs leading-relaxed ${l.quien === 'cira' ? 'text-brand-text' : 'text-brand-text-dim'}`}>
                        <strong>{l.quien === 'cira' ? 'Cira' : 'Tú'}:</strong> {l.texto}
                      </p>
                    ))}
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={silenciar}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 border border-brand-outline rounded-xl text-xs text-brand-text hover:bg-brand-surface-high cursor-pointer"
                      aria-pressed={silenciado}
                    >
                      {silenciado ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      {silenciado ? 'Activar micro' : 'Silenciar'}
                    </button>
                    <button
                      onClick={() => colgar()}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-brand-danger text-brand-surface rounded-xl text-xs font-bold hover:bg-brand-danger/90 cursor-pointer"
                    >
                      <PhoneOff className="w-4 h-4" /> Colgar
                    </button>
                  </div>
                </div>
              )}

              {fase === 'terminada' && (
                <div className="space-y-4">
                  {error ? (
                    <Aviso tipo="error" titulo="Llamada cortada">{error}</Aviso>
                  ) : (
                    <Aviso tipo="exito" titulo="Llamada terminada">
                      Si Cira ha hecho o cambiado una reserva, ya está en el plano y en la agenda. Los mensajes que se
                      habrían enviado al cliente están en la bandeja de avisos.
                    </Aviso>
                  )}
                  <button
                    onClick={onClose}
                    className="w-full py-2.5 bg-brand-primary text-brand-surface rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Volver al panel
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

const BotonTexto: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    onClick={onClick}
    className="w-full flex items-center justify-center gap-2 py-2.5 border border-brand-outline rounded-xl text-xs text-brand-text hover:bg-brand-surface-high cursor-pointer"
  >
    <MessageSquare className="w-4 h-4" aria-hidden="true" /> Prefiero probar por texto
  </button>
);
