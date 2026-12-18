import React, { useState, useEffect, useMemo } from 'react';
import { Table, Reservation } from '../types';
import type { Turno } from '../api';
import { ALLERGIES_OPTIONS, AUTO_CONFIRM_TEMPLATES } from '../data';
import { X, Calendar, Clock, User, Phone, Users, FileText, Check, AlertTriangle, MessageSquare, Send, BellRing, Sparkles, Link2, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { TimelineMesa } from './TimelineMesa';
import { estaViva, ocupaMesa, minutosDe } from '../turnos';

interface ReservationModalProps {
  isOpen: boolean;
  onClose: () => void;
  table: Table | null;
  activeReservation: Reservation | null;
  /** Todas las reservas cargadas: el calendario filtra las de esta mesa y día. */
  reservations: Reservation[];
  /** Mesas de la planta actual: de aquí sale la lista para fusionar. */
  tables: Table[];
  /** Franjas de servicio del local, para saber qué horas se pueden pintar. */
  turnos: Turno[];
  defaultSeatedDuration: number;
  /** Día que se está mirando en el plano. Una reserva nueva nace ahí, no en hoy. */
  fechaPorDefecto: string;
  /**
   * Devuelve una promesa que rechaza si el servidor no acepta la reserva
   * (mesa ocupada, fuera de horario, capacidad insuficiente...). El modal
   * espera esa respuesta antes de cerrarse — si falla, se queda abierto con
   * el motivo real a la vista, en vez de cerrarse igual y dejar el aviso
   * flotando sin formulario donde corregirlo.
   */
  onSaveReservation: (reservation: Omit<Reservation, 'id' | 'createdAt'> & { id?: string }) => Promise<void>;
  onCancelReservation: (id: string) => void;
  onSeatedReservation: (id: string) => void;
  onCompleteReservation: (id: string) => void;
}

export const ReservationModal: React.FC<ReservationModalProps> = ({
  isOpen,
  onClose,
  table,
  activeReservation,
  reservations,
  tables,
  turnos,
  defaultSeatedDuration,
  fechaPorDefecto,
  onSaveReservation,
  onCancelReservation,
  onSeatedReservation,
  onCompleteReservation,
}) => {
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [date, setDate] = useState<string>('');
  const [time, setTime] = useState<string>('');
  const [pax, setPax] = useState<number>(2);
  // Segunda mesa fusionada, para grupos que no caben en la principal ni con
  // una silla de más. '' = sin fusionar, que es el caso normal.
  const [secondaryTableId, setSecondaryTableId] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [allergies, setAllergies] = useState<string[]>([]);
  const [autoConfirmMessage, setAutoConfirmMessage] = useState<boolean>(true);
  const [customDurationMinutes, setCustomDurationMinutes] = useState<number>(120);
  
  // Custom states for message simulator
  const [showMsgSimulator, setShowMsgSimulator] = useState<boolean>(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string>('whatsapp_standard');
  const [simulatedSendSuccess, setSimulatedSendSuccess] = useState<boolean>(false);

  // Guardado: mientras se espera al servidor no se cierra la ventana, y si
  // rechaza la reserva el motivo se queda a la vista, junto al formulario.
  const [guardando, setGuardando] = useState<boolean>(false);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);

  /**
   * Qué reserva se está gestionando AHORA. Empieza siendo la que traía el panel,
   * pero puede cambiar sin cerrar la ventana: la agenda deja saltar de una
   * reserva a otra, o a una nueva.
   *
   * Antes esto era solo la prop y ahí estaba el fallo: una mesa con reserva a
   * las 14:00 abría siempre esa, así que no había forma de añadirle la cena. La
   * mesa quedaba bloqueada el día entero.
   */
  const [reservaActiva, setReservaActiva] = useState<Reservation | null>(null);

  // Al abrir la ventana se parte de lo que diga el panel; a partir de ahí manda
  // lo que el usuario elija dentro.
  useEffect(() => {
    if (isOpen) setReservaActiva(activeReservation);
  }, [isOpen, activeReservation]);

  // Load/reset form based on active reservation
  useEffect(() => {
    if (isOpen) {
      setShowMsgSimulator(false);
      setSimulatedSendSuccess(false);
      setErrorGuardado(null);

      if (reservaActiva) {
        setCustomerName(reservaActiva.customerName);
        setCustomerPhone(reservaActiva.customerPhone);
        setDate(reservaActiva.date);
        setTime(reservaActiva.time);
        setPax(reservaActiva.pax);
        setSecondaryTableId(reservaActiva.secondaryTableId || '');
        setNotes(reservaActiva.notes);
        setAllergies(reservaActiva.allergies);
        setAutoConfirmMessage(reservaActiva.autoConfirmMessage);
        setCustomDurationMinutes(reservaActiva.customDurationMinutes || 120);
      } else {
        // Create new reservation defaults
        setCustomerName('');
        setCustomerPhone('');
        // El día que se está mirando, no hoy: si el usuario está en el plano
        // del sábado y añade una reserva, es para el sábado.
        setDate(fechaPorDefecto || new Date().toISOString().split('T')[0]);
        setTime('20:30'); // Default dinner peak
        setPax(table ? table.seats : 4);
        setSecondaryTableId('');
        setNotes('');
        setAllergies([]);
        setAutoConfirmMessage(true);
        // La duración estándar la fija el restaurante en Configuración; antes
        // vivía solo en este navegador y el servidor no la conocía.
        setCustomDurationMinutes(defaultSeatedDuration);
      }
    }
  }, [isOpen, reservaActiva, table, defaultSeatedDuration, fechaPorDefecto]);

  /**
   * La mesa principal DE VERDAD. `table` es solo la que se pulsó para abrir
   * el modal — si se pulsó la mesa secundaria de una reserva fusionada,
   * `table` apunta a ELLA, no a la principal real. Todo lo que decide
   * capacidad, candidatas de fusión o qué se guarda usa esta, nunca `table`
   * directamente, o editar una reserva fusionada desde su mesa secundaria
   * le robaría la mesa principal a la reserva sin que nadie lo pidiera.
   */
  const mesaPrincipal = reservaActiva
    ? tables.find((t) => t.id === reservaActiva.tableId) || table
    : table;

  /**
   * Lo que ya ocupa esta mesa ese día. Depende de `date` a propósito: si se
   * cambia el día en el formulario, el calendario tiene que repintarse con las
   * reservas del día nuevo, no seguir enseñando las del anterior.
   */
  const reservasDeEstaMesa = useMemo(() => {
    const mesaId = mesaPrincipal?.id ?? reservaActiva?.tableId ?? '';
    if (!mesaId) return [];
    // ocupaMesa cuenta también las reservas que fusionaron ESTA mesa como
    // secundaria: si no, abrir la mesa fusionada la vería libre.
    return reservations.filter((r) => ocupaMesa(r, mesaId) && r.date === date && estaViva(r));
  }, [reservations, mesaPrincipal?.id, reservaActiva?.tableId, date]);

  /**
   * Otras mesas de la planta libres a esta hora, candidatas a fusionarse con
   * la principal. Mismo criterio de solape que usa el servidor (fin
   * excluido), para que lo que se ofrece aquí sea lo mismo que se va a
   * aceptar al guardar.
   */
  const mesasLibresParaFusion = useMemo(() => {
    const principal = mesaPrincipal;
    if (!principal) return [];
    const ini = minutosDe(time);
    const fin = ini + customDurationMinutes;
    return tables
      .filter((t) => t.id !== principal.id)
      .filter((t) => {
        const ocupada = reservations.some((r) => {
          if (r.id === reservaActiva?.id) return false;
          if (!estaViva(r) || r.date !== date || !ocupaMesa(r, t.id)) return false;
          const rIni = minutosDe(r.time);
          const rFin = rIni + (r.customDurationMinutes || defaultSeatedDuration);
          return ini < rFin && rIni < fin;
        });
        return !ocupada;
      });
  }, [mesaPrincipal, tables, reservations, date, time, customDurationMinutes, reservaActiva?.id, defaultSeatedDuration]);

  const mesaFusion = tables.find((t) => t.id === secondaryTableId) || null;

  // Sin mesa solo tiene sentido si estamos editando una reserva existente
  // (p. ej. una reserva del calendario cuya mesa fue eliminada del plano).
  if (!isOpen || (!table && !reservaActiva)) return null;

  const handleQuickSeating = async () => {
    if (!table || guardando) return;
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const timeStr = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });

    setGuardando(true);
    setErrorGuardado(null);
    try {
      await onSaveReservation({
        customerName: 'Cliente de Paso',
        customerPhone: '+56 9 1234 5678',
        date: todayStr,
        time: timeStr,
        pax: table.seats, // Default to table capacity
        tableId: table.id,
        status: 'seated',
        seatedAt: now.toISOString(),
        notes: 'Ocupación rápida sin reserva previa',
        allergies: [],
        autoConfirmMessage: false,
        customDurationMinutes: customDurationMinutes
      });
      onClose();
    } catch (err: any) {
      setErrorGuardado(err?.message || 'No se pudo ocupar la mesa.');
    } finally {
      setGuardando(false);
    }
  };

  const toggleAllergy = (allergy: string) => {
    setAllergies(prev =>
      prev.includes(allergy) ? prev.filter(a => a !== allergy) : [...prev, allergy]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || guardando) return;

    setGuardando(true);
    setErrorGuardado(null);
    try {
      await onSaveReservation({
        ...(reservaActiva ? { id: reservaActiva.id, seatedAt: reservaActiva.seatedAt } : {}),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || '+56 9 1234 5678',
        date,
        time,
        pax,
        tableId: mesaPrincipal ? mesaPrincipal.id : (reservaActiva?.tableId ?? ''),
        secondaryTableId,
        status: reservaActiva ? reservaActiva.status : 'confirmed',
        notes: notes.trim(),
        allergies,
        autoConfirmMessage,
        customDurationMinutes
      });
      onClose();
    } catch (err: any) {
      setErrorGuardado(err?.message || 'No se pudo guardar la reserva.');
    } finally {
      setGuardando(false);
    }
  };

  // Compile WhatsApp template string with live variables
  const getCompiledMessageText = () => {
    const template = AUTO_CONFIRM_TEMPLATES.find(t => t.id === selectedTemplate)?.text || '';
    const formattedDate = new Date(date).toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    return template
      .replace('{{NAME}}', customerName || '[Cliente]')
      .replace('{{DATE}}', formattedDate)
      .replace('{{TIME}}', time)
      .replace('{{PAX}}', pax.toString());
  };

  // Simulate Sending SMS/WhatsApp confirm
  const handleSimulateSend = () => {
    setSimulatedSendSuccess(true);
    setTimeout(() => {
      setSimulatedSendSuccess(false);
      setShowMsgSimulator(false);
    }, 2500);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cira-noche/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="w-full max-w-4xl bg-brand-surface border border-brand-outline rounded-2xl shadow-2xl overflow-hidden flex flex-col md:flex-row max-h-[90vh]"
        >
          
          {/* Main Booking Form */}
          <form onSubmit={handleSave} className="flex-1 flex flex-col overflow-hidden">
            {/* Header */}
            <div className="p-4 bg-brand-surface-low border-b border-brand-outline flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono px-2 py-0.5 bg-brand-primary/10 border border-brand-primary/30 text-brand-primary rounded font-bold">
                  {mesaPrincipal ? mesaPrincipal.name : 'Sin mesa asignada'}
                  {mesaFusion && ` + ${mesaFusion.name}`}
                </span>
                <h3 className="font-display leading-none text-xl text-brand-text">
                  {reservaActiva ? 'Gestionar Reserva' : 'Nueva Reserva de Mesa'}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-brand-muted hover:text-brand-secondary transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable form body */}
            <div className="flex-1 p-5 overflow-y-auto space-y-4">
              
              {/* Quick Walk-in Option */}
              {!reservaActiva && table && (
                <div className="p-3 bg-brand-success/10 border border-brand-success/20 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shrink-0">
                  <div className="space-y-0.5">
                    <h4 className="text-xs font-sans font-bold text-brand-success flex items-center gap-1.5">
                      <Sparkles className="w-4.5 h-4.5 text-brand-success animate-pulse" />
                      Ocupación Express (Cliente de Paso)
                    </h4>
                    <p className="text-[10px] text-brand-muted">
                      ¿Llegaron de improviso? Ocupa la mesa de inmediato con datos genéricos sin rellenar el formulario.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={handleQuickSeating}
                    className="w-full sm:w-auto bg-brand-success hover:bg-brand-success/90 active:scale-95 text-brand-surface font-sans font-bold text-xs px-4 py-2 rounded-lg flex items-center justify-center gap-1.5 shadow-lg shadow-brand-success/10 transition-all cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    ⚡ Ocupar Mesa Ya
                  </button>
                </div>
              )}

              {/* La mesa no llega: silla extra si falta poco, o fusionar con otra.
                  Usa mesaPrincipal, no `table`: si se abrió esta reserva desde
                  su mesa secundaria, `table` sería esa secundaria, no la
                  principal real, y la capacidad se compararía contra la mesa
                  equivocada. */}
              {mesaPrincipal && (pax > mesaPrincipal.seats || mesaFusion) && (
                <div className="space-y-2">
                  {pax > mesaPrincipal.seats && (
                    <div className="flex items-start gap-2 bg-brand-tertiary/10 border border-brand-tertiary/30 p-2.5 rounded-lg text-xs text-brand-tertiary">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Capacidad excedida:</span> {mesaPrincipal.name} tiene {mesaPrincipal.seats} asientos y el grupo es de {pax}.{' '}
                        {mesaFusion
                          ? `Fusionada con ${mesaFusion.name} (${mesaPrincipal.seats + mesaFusion.seats} plazas en conjunto).`
                          : pax - mesaPrincipal.seats <= 1
                            ? 'Se añadirá una silla extra al guardar.'
                            : 'Elige una mesa para fusionar — sin ella, esta reserva no se podrá guardar.'}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-brand-muted shrink-0" />
                    <select
                      value={secondaryTableId}
                      onChange={(e) => setSecondaryTableId(e.target.value)}
                      className="flex-1 bg-brand-surface-low border border-brand-outline rounded-lg px-2.5 py-2 text-xs text-brand-text font-sans focus:outline-none focus:border-brand-primary cursor-pointer"
                    >
                      <option value="">
                        {pax > mesaPrincipal.seats && pax - mesaPrincipal.seats <= 1 ? 'Sin fusionar (una silla extra)' : 'Sin fusionar'}
                      </option>
                      {mesasLibresParaFusion.map((t) => (
                        <option key={t.id} value={t.id}>
                          Fusionar con {t.name} ({t.seats} plazas · {mesaPrincipal.seats + t.seats} en conjunto)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Customer Base Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] uppercase font-mono text-brand-muted block mb-1">Nombre del Cliente *</label>
                  <div className="relative">
                    <User className="absolute top-2.5 left-3 w-4 h-4 text-brand-muted" />
                    <input
                      type="text"
                      required
                      placeholder="ej. Alejandro Sanz"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full bg-brand-surface-low border border-brand-outline rounded-lg pl-9 pr-3 py-2 text-xs text-brand-text font-sans focus:outline-none focus:border-brand-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase font-mono text-brand-muted block mb-1">Número de Teléfono</label>
                  <div className="relative">
                    <Phone className="absolute top-2.5 left-3 w-4 h-4 text-brand-muted" />
                    <input
                      type="tel"
                      placeholder="ej. +56 9 8274 1928"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="w-full bg-brand-surface-low border border-brand-outline rounded-lg pl-9 pr-3 py-2 text-xs text-brand-text font-sans focus:outline-none focus:border-brand-primary"
                    />
                  </div>
                </div>
              </div>

              {/* Booking Details */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] uppercase font-mono text-brand-muted block mb-1">Fecha</label>
                  <div className="relative">
                    <Calendar className="absolute top-2.5 left-3 w-4 h-4 text-brand-muted pointer-events-none" />
                    <input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full bg-brand-surface-low border border-brand-outline rounded-lg pl-9 pr-2 py-2 text-xs text-brand-text font-sans focus:outline-none focus:border-brand-primary cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase font-mono text-brand-muted block mb-1">Hora</label>
                  <div className="relative">
                    <Clock className="absolute top-2.5 left-3 w-4 h-4 text-brand-muted pointer-events-none" />
                    <input
                      type="time"
                      required
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className="w-full bg-brand-surface-low border border-brand-outline rounded-lg pl-9 pr-2 py-2 text-xs text-brand-text font-mono focus:outline-none focus:border-brand-primary cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase font-mono text-brand-muted block mb-1">Personas (Pax)</label>
                  <div className="relative">
                    <Users className="absolute top-2.5 left-3 w-4 h-4 text-brand-muted pointer-events-none" />
                    <input
                      type="number"
                      required
                      min="1"
                      max="20"
                      value={pax}
                      onChange={(e) => setPax(Number(e.target.value))}
                      className="w-full bg-brand-surface-low border border-brand-outline rounded-lg pl-9 pr-2 py-2 text-xs text-brand-text font-mono focus:outline-none focus:border-brand-primary"
                    />
                  </div>
                </div>
              </div>

              {/* Ocupación de la mesa ese día: qué tramos están cogidos y cuáles no */}
              <TimelineMesa
                turnos={turnos}
                fecha={date}
                reservasDelDia={reservasDeEstaMesa}
                duracionPorDefecto={defaultSeatedDuration}
                horaSeleccionada={time}
                duracionSeleccionada={customDurationMinutes}
                reservaEditandoId={reservaActiva?.id}
                onElegirHora={setTime}
                onElegirReserva={setReservaActiva}
                onNuevaReserva={() => setReservaActiva(null)}
              />

              {/* Diet / Allergies Multi-Selection */}
              <div>
                <span className="text-[10px] uppercase font-mono text-brand-muted block mb-2">Preferencias Alimentarias / Alergias</span>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGIES_OPTIONS.map((allergy) => {
                    const isSelected = allergies.includes(allergy);
                    return (
                      <button
                        key={allergy}
                        type="button"
                        onClick={() => toggleAllergy(allergy)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-sans transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-brand-secondary/15 border-brand-secondary text-brand-secondary font-semibold'
                            : 'bg-brand-surface-low border-brand-outline text-brand-muted hover:border-brand-muted/40'
                        }`}
                      >
                        {allergy}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Additional Comments */}
              <div>
                <label className="text-[10px] uppercase font-mono text-brand-muted block mb-1">Observaciones adicionales / Notas</label>
                <div className="relative">
                  <FileText className="absolute top-2.5 left-3 w-4 h-4 text-brand-muted" />
                  <textarea
                    rows={2}
                    placeholder="ej. Velada de aniversario, preparar copa de champagne de bienvenida..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-brand-surface-low border border-brand-outline rounded-lg pl-9 pr-3 py-2 text-xs text-brand-text font-sans focus:outline-none focus:border-brand-primary"
                  />
                </div>
              </div>

              {/* Push notifications & confirmation options */}
              <div className="flex items-center gap-2 pt-2 pb-1 border-b border-brand-outline/50">
                <input
                  type="checkbox"
                  id="auto_message_checkbox"
                  checked={autoConfirmMessage}
                  onChange={(e) => setAutoConfirmMessage(e.target.checked)}
                  className="w-4 h-4 accent-brand-primary cursor-pointer bg-brand-surface border-brand-outline rounded"
                />
                <label htmlFor="auto_message_checkbox" className="text-xs text-brand-text font-sans cursor-pointer">
                  Enviar recordatorios push automáticos (15m antes, mañana)
                </label>
              </div>

              {/* Customizable Table Occupied Duration Limit */}
              <div className="bg-brand-surface-low border border-brand-outline rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-brand-text font-sans font-bold text-[11px] uppercase tracking-wider">
                    <Clock className="w-4 h-4 text-brand-primary" />
                    Límite de Tiempo en Mesa
                  </div>
                  <div className="font-mono text-xs font-bold bg-brand-primary/10 text-brand-primary px-2 py-0.5 rounded border border-brand-primary/20">
                    {customDurationMinutes} min ({Math.floor(customDurationMinutes / 60)}h {customDurationMinutes % 60}m)
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[9px] text-brand-muted uppercase font-mono">
                    <span>Ajustar Duración del Comensal</span>
                    <span>15m - 240m</span>
                  </div>
                  <input
                    type="range"
                    min="15"
                    max="240"
                    step="15"
                    value={customDurationMinutes}
                    onChange={(e) => setCustomDurationMinutes(Number(e.target.value))}
                    className="w-full accent-brand-primary cursor-pointer h-1 bg-brand-surface rounded-lg border border-brand-outline"
                  />
                  
                  {/* Quick Preset Buttons */}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {[30, 60, 90, 120, 150, 180, 240].map((mins) => {
                      const isSelected = customDurationMinutes === mins;
                      let label = `${mins}m`;
                      if (mins === 60) label = "1h";
                      if (mins === 120) label = "2h (Estándar)";
                      if (mins === 180) label = "3h";
                      if (mins === 240) label = "4h";
                      
                      return (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setCustomDurationMinutes(mins)}
                          className={`px-2 py-0.5 rounded text-[9px] font-sans transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-brand-primary text-brand-surface font-bold'
                              : 'bg-brand-surface border border-brand-outline text-brand-muted hover:border-brand-muted/40'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* If the reservation is already seated, show a live ticking countdown in the modal */}
                {reservaActiva && reservaActiva.status === 'seated' && reservaActiva.seatedAt && (
                  <div className="mt-2 pt-2 border-t border-brand-outline/60 flex items-center justify-between text-[11px] bg-brand-surface/45 p-2 rounded-lg border border-brand-outline">
                    <span className="text-brand-muted">Sentado: <strong className="text-brand-text font-mono">{new Date(reservaActiva.seatedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</strong></span>
                    <LocalModalCountdown seatedAt={reservaActiva.seatedAt} customDurationMinutes={customDurationMinutes} />
                  </div>
                )}
              </div>
            </div>

            {/* Form Footer / Quick Status Actions */}
            <div className="p-4 bg-brand-surface-low border-t border-brand-outline flex flex-wrap gap-3 shrink-0">

              {/* Motivo real del servidor si el guardado se rechazó. Se queda
                  aquí, con el formulario todavía abierto, en vez de cerrarse
                  la ventana y dejar el aviso flotando sin dónde corregirlo. */}
              {errorGuardado && (
                <div className="w-full flex items-start gap-2 bg-brand-secondary/10 border border-brand-secondary/30 text-brand-secondary p-2.5 rounded-lg text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorGuardado}</span>
                </div>
              )}

              {/* Existing Reservation Operations */}
              {reservaActiva && (
                <div className="flex gap-2 w-full sm:w-auto border-b sm:border-b-0 sm:border-r border-brand-outline pb-3 sm:pb-0 pr-0 sm:pr-3 mb-1 sm:mb-0">
                  {reservaActiva.status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => onSeatedReservation(reservaActiva.id)}
                      className="flex-1 sm:flex-initial bg-brand-success/15 hover:bg-brand-success/25 border border-brand-success/30 text-brand-success text-xs px-3 py-2 rounded-lg font-bold font-sans cursor-pointer transition-all"
                    >
                      Sentar Comensal
                    </button>
                  )}
                  {reservaActiva.status === 'seated' && (
                    <button
                      type="button"
                      onClick={() => onCompleteReservation(reservaActiva.id)}
                      className="flex-1 sm:flex-initial bg-brand-primary/10 hover:bg-brand-primary/20 border border-brand-primary/30 text-brand-primary text-xs px-3 py-2 rounded-lg font-bold font-sans cursor-pointer transition-all"
                    >
                      Servicio Finalizado
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('¿Seguro de cancelar esta reserva?')) {
                        onCancelReservation(reservaActiva.id);
                        onClose();
                      }
                    }}
                    className="flex-1 sm:flex-initial hover:bg-brand-danger/10 border border-brand-danger/20 text-brand-danger text-xs px-3 py-2 rounded-lg font-sans cursor-pointer transition-all"
                  >
                    Cancelar Cita
                  </button>
                </div>
              )}

              {/* Standard actions */}
              <div className="flex-1 flex gap-3 justify-end">
                {customerPhone && (
                  <button
                    type="button"
                    onClick={() => setShowMsgSimulator(true)}
                    className="bg-brand-surface-high border border-brand-outline hover:bg-brand-surface-highest text-brand-text text-xs px-3 py-2 rounded-lg font-sans font-medium flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <MessageSquare className="w-4 h-4 text-brand-primary" />
                    Ver Mensaje WhatsApp
                  </button>
                )}
                
                {!reservaActiva && table && (
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={async () => {
                      if (guardando) return;
                      const now = new Date();
                      setGuardando(true);
                      setErrorGuardado(null);
                      try {
                        await onSaveReservation({
                          customerName: customerName.trim() || 'Cliente de Paso',
                          customerPhone: customerPhone.trim() || '+56 9 1234 5678',
                          date: date || now.toISOString().split('T')[0],
                          time: time || now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false }),
                          pax,
                          tableId: table.id,
                          secondaryTableId,
                          status: 'seated',
                          seatedAt: now.toISOString(),
                          notes: notes.trim() || 'Ocupación directa',
                          allergies,
                          autoConfirmMessage: false,
                          customDurationMinutes
                        });
                        onClose();
                      } catch (err: any) {
                        setErrorGuardado(err?.message || 'No se pudo guardar la reserva.');
                      } finally {
                        setGuardando(false);
                      }
                    }}
                    className="bg-brand-success/15 hover:bg-brand-success/25 border border-brand-success/30 text-brand-success font-sans font-bold text-xs px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    ⚡ Guardar y Sentar
                  </button>
                )}
                
                <button
                  type="submit"
                  disabled={guardando}
                  className="bg-brand-primary text-brand-surface font-sans font-bold text-xs px-4 py-2 rounded-lg shadow-lg hover:bg-brand-primary/90 transition-all flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 stroke-[3]" />}
                  {guardando ? 'Guardando…' : reservaActiva ? 'Guardar Cambios' : 'Agendar Reserva'}
                </button>
              </div>

            </div>
          </form>

          {/* WhatsApp / SMS Automatic Message Previewer Side-Drawer */}
          {showMsgSimulator && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 340, opacity: 1 }}
              className="border-t md:border-t-0 md:border-l border-brand-outline bg-brand-surface-low p-4 flex flex-col justify-between shrink-0 overflow-y-auto"
            >
              <div>
                <div className="flex items-center justify-between border-b border-brand-outline pb-2 mb-4">
                  <span className="font-sans font-bold text-xs text-brand-text flex items-center gap-1.5 uppercase">
                    <MessageSquare className="w-4 h-4 text-brand-primary" />
                    SIMULADOR AUTOMÁTICO
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowMsgSimulator(false)}
                    className="text-brand-muted hover:text-brand-secondary text-xs cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] font-mono text-brand-muted block uppercase mb-1">Seleccionar Plantilla</label>
                    <div className="flex gap-2">
                      {AUTO_CONFIRM_TEMPLATES.map((tmpl) => (
                        <button
                          key={tmpl.id}
                          type="button"
                          onClick={() => setSelectedTemplate(tmpl.id)}
                          className={`flex-1 text-center py-1 rounded text-[10px] font-sans border cursor-pointer ${
                            selectedTemplate === tmpl.id
                              ? 'bg-brand-primary/15 border-brand-primary text-brand-primary font-semibold'
                              : 'bg-brand-surface border-brand-outline text-brand-muted hover:bg-brand-surface-high'
                          }`}
                        >
                          {tmpl.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* WhatsApp Box Layout Mock */}
                  <div className="bg-[#0b141a] rounded-xl border border-brand-outline overflow-hidden shadow-inner">
                    {/* Phone Header */}
                    <div className="bg-[#075e54] text-white px-3 py-2 flex items-center gap-2">
                      <div className="w-7 h-7 bg-brand-surface-high rounded-full flex items-center justify-center font-bold text-xs uppercase font-sans text-brand-text">
                        {customerName ? customerName.slice(0, 2) : 'CL'}
                      </div>
                      <div>
                        <p className="font-sans font-bold text-[11px] leading-tight">{customerName || 'Cliente'}</p>
                        <p className="text-[8px] font-mono opacity-80 leading-none">{customerPhone || '+56 9 1234 5678'}</p>
                      </div>
                    </div>
                    {/* Phone Body */}
                    <div className="p-3 bg-[#e5ddd5] min-h-[160px] relative flex flex-col justify-end">
                      <div className="absolute inset-0 opacity-[0.06] bg-cover pointer-events-none" style={{ backgroundImage: "url('https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png')" }} />
                      
                      <div className="relative bg-white text-black p-2.5 rounded-lg rounded-tr-none shadow text-[11px] leading-relaxed max-w-[90%] self-end">
                        <p>{getCompiledMessageText()}</p>
                        <span className="text-[8px] text-brand-muted block text-right mt-1">
                          {time} ✓✓
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Simulation triggers */}
              <div className="pt-4 border-t border-brand-outline mt-6">
                <button
                  type="button"
                  disabled={simulatedSendSuccess}
                  onClick={handleSimulateSend}
                  className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-lg font-sans font-bold text-xs cursor-pointer transition-all ${
                    simulatedSendSuccess
                      ? 'bg-brand-primary text-brand-surface'
                      : 'bg-[#25D366] text-white hover:bg-[#20ba5a]'
                  }`}
                >
                  {simulatedSendSuccess ? (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      ¡Mensaje Enviado al Celular!
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      Simular Envío WhatsApp
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

const LocalModalCountdown: React.FC<{ seatedAt: string; customDurationMinutes: number }> = ({ seatedAt, customDurationMinutes }) => {
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const seatedTime = new Date(seatedAt).getTime();
  const limitMs = customDurationMinutes * 60 * 1000;
  const elapsedMs = now.getTime() - seatedTime;
  const remainingMs = limitMs - elapsedMs;

  if (remainingMs > 0) {
    const totalSecs = Math.floor(remainingMs / 1000);
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    const s = totalSecs % 60;
    const formatted = `${h > 0 ? h + 'h ' : ''}${m}m ${s}s`;

    return (
      <div className="flex items-center gap-1.5 font-sans">
        <span className="text-brand-muted">Restan:</span>
        <span className={`font-mono font-bold px-1.5 py-0.5 rounded ${
          remainingMs < 15 * 60 * 1000 
            ? 'bg-brand-danger/25 text-brand-danger border border-brand-danger/40 animate-pulse' 
            : 'bg-brand-success/25 text-brand-success border border-brand-success/40'
        }`}>
          {formatted}
        </span>
      </div>
    );
  } else {
    return (
      <span className="font-mono font-bold text-brand-danger bg-brand-danger/10 border border-brand-danger/30 px-1.5 py-0.5 rounded animate-pulse">
        ¡TIEMPO AGOTADO!
      </span>
    );
  }
};
