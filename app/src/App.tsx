import React, { useState, useEffect, useRef } from 'react';
import { Table, Reservation, NotificationLog, TableStatus, Decoration } from './types';
import { VistaTurno, ETIQUETA_TURNO, esDelTurno, estaViva, turnoActual, ocupaMesa } from './turnos';
import { INITIAL_DECORATIONS } from './data';
import * as api from './api';
import { Customer, Dish, Session } from './api';
import { FloorPlan } from './components/FloorPlan';
import { CalendarView } from './components/CalendarView';
import { ReservationModal } from './components/ReservationModal';
import { NotificationCenter } from './components/NotificationCenter';
import { CallSimulator } from './components/CallSimulator';
import { LlamadaWeb } from './components/LlamadaWeb';
import { MenuView } from './components/MenuView';
import { CustomersView } from './components/CustomersView';
import { SettingsView } from './components/SettingsView';
import { LoginView } from './components/LoginView';
import { AgendaDelDia } from './components/AgendaDelDia';
import { CiraWordmark, Aviso } from './components/CiraMarca';
import { 
  WifiOff,
  Layers, 
  Calendar, 
  Bell, 
  Sparkles, 
  PhoneCall, 
  Clock, 
  Mail, 
  HelpCircle, 
  SlidersHorizontal,
  PlusCircle,
  TrendingUp,
  RotateCcw,
  BookOpen,
  Upload,
  FileText,
  Users,
  Settings as SettingsIcon,
  LogOut,
  Edit3,
  Trash2,
  Mic,
  MessageSquare
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Cada cuánto se refresca el estado desde Supabase (vía la API del backend).
// Así las reservas creadas por el agente de voz o WhatsApp aparecen solas.
const POLL_INTERVAL_MS = 20000;

const Panel: React.FC<{ session: Session; onLogout: () => void; theme: 'dark' | 'light'; onThemeChange: (t: 'dark' | 'light') => void }> = ({ session, onLogout, theme, onThemeChange }) => {
  // Claves de localStorage namespaceadas por local: dos restaurantes en el
  // mismo navegador no deben pisarse la decoración ni los ajustes.
  const ns = (k: string) => `cira:${session.restaurant.slug}:${k}`;
  // --- Estado remoto: Airtable es la única base de datos ---
  const [tables, setTables] = useState<Table[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // El plano (decoraciones y plantas) vive en Supabase, no en el navegador:
  // era lo único del panel que cambiaba según el dispositivo desde el que se
  // mirase, y con la barra convertida en decoración eso dejó de ser tolerable.
  const [decorations, setDecorations] = useState<Decoration[]>([]);
  const [floors, setFloors] = useState<api.Floor[]>([]);
  const [selectedFloorId, setSelectedFloorId] = useState<string | null>(null);

  const [isToleranceEnabled, setIsToleranceEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem(ns('tolerance_enabled'));
    return saved ? JSON.parse(saved) : true;
  });

  /**
   * Duración estándar de una mesa. La manda el restaurante (Configuración →
   * Horario de servicio); el localStorage solo sirve para no arrancar en blanco
   * mientras llega la respuesta, y como red de seguridad si la petición falla.
   */
  const [defaultSeatedDuration, setDefaultSeatedDuration] = useState<number>(() => {
    const saved = localStorage.getItem(ns('default_seated_duration'));
    return saved ? JSON.parse(saved) : 120; // 2 hours by default
  });

  /** Franjas de servicio del local. Vacío = aún sin cargar o sin configurar. */
  const [turnos, setTurnos] = useState<api.Turno[]>([]);

  const [notifications, setNotifications] = useState<NotificationLog[]>([]);

  // --- UI Layout States ---
  const [activeTab, setActiveTab] = useState<'floor' | 'calendar' | 'menu' | 'customers' | 'settings'>('floor');
  const [pdfFile, setPdfFile] = useState<string | null>(() => {
    return localStorage.getItem(ns('pdf_data'));
  });
  const [pdfFileName, setPdfFileName] = useState<string | null>(() => {
    return localStorage.getItem(ns('pdf_name'));
  });

  const handlePdfUpload = (base64: string, name: string) => {
    setPdfFile(base64);
    setPdfFileName(name);
    localStorage.setItem(ns('pdf_data'), base64);
    localStorage.setItem(ns('pdf_name'), name);
  };

  const handlePdfRemove = () => {
    setPdfFile(null);
    setPdfFileName(null);
    localStorage.removeItem(ns('pdf_data'));
    localStorage.removeItem(ns('pdf_name'));
  };

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    return new Date().toISOString().split('T')[0];
  });

  // Turno que se está mirando. Arranca en el que toca ahora mismo: al abrir el
  // panel a media tarde, lo que interesa es la cena, no lo que pasó al mediodía.
  const [selectedShift, setSelectedShift] = useState<VistaTurno>(() => turnoActual());

  const [currentTime, setCurrentTime] = useState<Date>(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  // Reserva abierta desde el calendario (permite editar aunque no tenga mesa asignada)
  const [editingReservation, setEditingReservation] = useState<Reservation | null>(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState<boolean>(false);
  const [isCallOpen, setIsCallOpen] = useState<boolean>(false);
  const [isVozOpen, setIsVozOpen] = useState<boolean>(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState<boolean>(false);
  const [isConfigDropdownOpen, setIsConfigDropdownOpen] = useState<boolean>(false);

  const handleToggleNotifications = () => {
    setIsNotificationsOpen(prev => {
      const next = !prev;
      if (next) {
        // Mark all as read
        setNotifications(curr => curr.map(n => ({ ...n, read: true })));
      }
      return next;
    });
    setIsConfigDropdownOpen(false);
  };

  const handleToggleConfigDropdown = () => {
    setIsConfigDropdownOpen(prev => !prev);
    setIsNotificationsOpen(false);
  };
  
  // Quick banner alerts state (simulates heads-up floating push notification on browser)
  const [bannerAlert, setBannerAlert] = useState<{ title: string; msg: string; type: string } | null>(null);

  // Pausar el polling mientras el usuario edita el plano o una reserva,
  // para que el refresco no le pise los cambios a medio hacer.
  useEffect(() => {
    isPollingPaused.current = isEditMode || isBookingModalOpen;
  }, [isEditMode, isBookingModalOpen]);

  // --- Carga inicial + polling desde Supabase (vía backend) ---
  const knownReservationIds = useRef<Set<string> | null>(null);
  const isPollingPaused = useRef(false);
  const isRefreshing = useRef(false);

  /**
   * Sube a la base el plano que este navegador tuviera guardado.
   *
   * Se ejecuta una sola vez, cuando la base todavía no tiene decoraciones. Si
   * no hay nada guardado se suben las de ejemplo, para que un local nuevo no
   * arranque con el lienzo desnudo. Al terminar se borra la copia local: dos
   * fuentes para el mismo dato acaban discrepando.
   */
  const subirDecoracionesLocales = async (plantas: api.Floor[]) => {
    const guardado = localStorage.getItem(ns('decorations'));
    const locales: Decoration[] = guardado ? JSON.parse(guardado) : INITIAL_DECORATIONS;
    if (locales.length === 0) return;

    const planta = plantas[0]?.id ?? null;
    try {
      const subidas: Decoration[] = [];
      for (const d of locales) {
        const { id: _viejo, ...campos } = d;
        subidas.push(await api.createDecoration({ ...campos, floorId: planta }));
      }
      setDecorations(subidas);
      localStorage.removeItem(ns('decorations'));
      addNotificationLog(
        'Plano Guardado en la Nube',
        `Las ${subidas.length} decoraciones del plano estaban solo en este navegador. ` +
          `Ya están en la base, así que se ven igual desde cualquier dispositivo.`,
        'system'
      );
    } catch (err) {
      // Que falle no debe impedir usar el panel: se reintenta al siguiente
      // arranque, porque la condición (base vacía) sigue cumpliéndose.
      console.error('No se pudieron subir las decoraciones locales:', err);
    }
  };

  const refreshFromServer = async (silent = true) => {
    // No pisar el estado local mientras el usuario arrastra mesas o edita,
    // ni solapar dos refrescos si la red va lenta (respuestas fuera de orden).
    if (isPollingPaused.current || isRefreshing.current) return;
    isRefreshing.current = true;
    try {
      const [remoteTables, remoteReservations, remoteCustomers, remoteMenu, remoteFloors, remoteDecorations, remoteHorario] =
        await Promise.all([
          api.fetchTables(),
          api.fetchReservations(),
          api.fetchCustomers(),
          api.fetchMenu(),
          api.fetchFloors(),
          api.fetchDecorations(),
          api.fetchTurnos(),
        ]);

      // Detectar reservas nuevas llegadas por voz/WhatsApp para notificar
      if (knownReservationIds.current) {
        const fresh = remoteReservations.filter(
          (r) => !knownReservationIds.current!.has(r.id) && r.status !== 'cancelled'
        );
        const NOMBRE_ORIGEN: Record<string, string> = {
          voz: 'el agente de voz',
          whatsapp: 'WhatsApp',
          thefork: 'TheFork',
          demo: 'la plataforma de pruebas',
          panel: 'el panel',
        };
        for (const r of fresh) {
          const origen = NOMBRE_ORIGEN[r.source || ''] || 'otro dispositivo';
          addNotificationLog(
            'Nueva Reserva Recibida',
            `${r.customerName} (${r.pax} pax) para el ${r.date} a las ${r.time}. Llegó desde ${origen}.`,
            'incoming_call'
          );
        }
      }
      knownReservationIds.current = new Set(remoteReservations.map((r) => r.id));

      setTables(remoteTables);
      setReservations(remoteReservations);
      setCustomers(remoteCustomers);
      setMenu(remoteMenu);
      setFloors(remoteFloors);
      setDecorations(remoteDecorations);
      setTurnos(remoteHorario.turnos);
      setDefaultSeatedDuration(remoteHorario.duracionReservaMin);

      // El plano vivía en el localStorage del navegador: distinto en cada
      // dispositivo y perdido al limpiarlo. Si la base aún no tiene nada pero
      // este navegador sí, se sube una vez y se olvida la copia local.
      if (remoteDecorations.length === 0) await subirDecoracionesLocales(remoteFloors);

      setApiError(null);
      setIsLoaded(true);
    } catch (err: any) {
      console.error('Error sincronizando con Airtable:', err);
      setApiError(err.message || 'Error de conexión con el servidor');
      if (!silent) alert('No se pudo conectar con la base de datos (Airtable). Revisa el servidor.');
    } finally {
      isRefreshing.current = false;
    }
  };

  useEffect(() => {
    refreshFromServer();
    const interval = setInterval(refreshFromServer, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    localStorage.setItem(ns('tolerance_enabled'), JSON.stringify(isToleranceEnabled));
  }, [isToleranceEnabled]);

  useEffect(() => {
    localStorage.setItem(ns('default_seated_duration'), JSON.stringify(defaultSeatedDuration));
  }, [defaultSeatedDuration]);

  // --- Real-Time Background Checker for Auto-Release (Tolerance & Seated Limit) ---
  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];

    const itemsToCancel: string[] = [];
    const itemsToComplete: string[] = [];

    reservations.forEach(r => {
      // 1. Check reservation late tolerance (15 mins)
      if (isToleranceEnabled && r.status === 'confirmed' && r.date === today) {
        const rDateTime = new Date(r.date + 'T' + r.time + ':00');
        const diffMs = currentTime.getTime() - rDateTime.getTime();

        // Solo dentro de la ventana 15min-2h de retraso. Sin el tope, abrir el
        // panel a última hora cancelaría EN AIRTABLE todas las reservas viejas
        // del día (las muy pasadas las cierra el job de reseñas del backend).
        if (diffMs > 15 * 60 * 1000 && diffMs < 2 * 60 * 60 * 1000) {
          itemsToCancel.push(r.id);
        }
      }

      // 2. Check seated service duration limit (e.g. 2 hours)
      if (r.status === 'seated' && r.seatedAt && r.date === today) {
        const seatedTime = new Date(r.seatedAt).getTime();
        const durationLimitMs = (r.customDurationMinutes || defaultSeatedDuration) * 60 * 1000;
        const elapsedMs = currentTime.getTime() - seatedTime;

        if (elapsedMs >= durationLimitMs) {
          itemsToComplete.push(r.id);
        }
      }
    });

    if (itemsToCancel.length > 0 || itemsToComplete.length > 0) {
      // Persistir en Supabase los cambios de estado automáticos
      itemsToCancel.forEach(id =>
        api.updateReservation(id, { status: 'cancelled' }).catch(err => console.error('auto-cancel:', err))
      );
      itemsToComplete.forEach(id =>
        api.updateReservation(id, { status: 'completed' }).catch(err => console.error('auto-complete:', err))
      );

      // Notificar FUERA del updater de estado (los updaters deben ser puros:
      // React puede ejecutarlos más de una vez y duplicaría las alertas).
      reservations.forEach(r => {
        const tableObj = tables.find(t => t.id === r.tableId);
        if (itemsToCancel.includes(r.id)) {
          addNotificationLog(
            "Tolerancia Excedida (Mesa Liberada)",
            `La mesa ${tableObj ? tableObj.name : 'asignada'} reservada para ${r.customerName} a las ${r.time} se ha liberado automáticamente por tardanza (tolerancia de 15 min superada).`,
            'system'
          );
        } else if (itemsToComplete.includes(r.id)) {
          addNotificationLog(
            "Mesa Liberada (Tiempo Finalizado)",
            `El tiempo de comida (${r.customDurationMinutes || defaultSeatedDuration} min) para ${r.customerName} en la ${tableObj ? tableObj.name : 'mesa'} ha finalizado. La mesa se liberó automáticamente.`,
            'system'
          );
        }
      });

      setReservations(prev => prev.map(r => {
        if (itemsToCancel.includes(r.id)) return { ...r, status: 'cancelled' };
        if (itemsToComplete.includes(r.id)) return { ...r, status: 'completed' };
        return r;
      }));
    }
  }, [currentTime, isToleranceEnabled, defaultSeatedDuration, tables]);

  // --- Sync Table Status dynamically based on active bookings of SELECTED DATE ---
  // If there's an active booking for the selected date, table status is 'reserved'. If a booking is 'seated', status is 'occupied'.
  useEffect(() => {
    // Create copy of tables
    setTables(prevTables => {
      let changed = false;
      const updated = prevTables.map(t => {
        // Una mesa fuera de servicio lo sigue estando aunque tenga reservas:
        // antes este efecto la devolvía a «libre» y el plano dejaba de avisar.
        if (t.status === 'out_of_service') return t;
        // Find if this table has an active reservation for the selected date
        const activeRes = reservations.find(
          r => ocupaMesa(r, t.id) && r.date === selectedDate && r.status !== 'completed' && r.status !== 'cancelled'
        );

        let targetStatus: TableStatus = 'free';
        if (activeRes) {
          if (activeRes.status === 'seated') {
            targetStatus = 'occupied';
          } else {
            targetStatus = 'reserved';
          }
        } else {
          // Keep its previous status unless it was occupied/reserved without actual reservation
          if (t.status !== 'free') {
            // Check if there was any manual override or if we should release it
            targetStatus = t.status === 'occupied' ? 'occupied' : 'free';
          }
        }

        if (t.status !== targetStatus) {
          changed = true;
          return { ...t, status: targetStatus };
        }
        return t;
      });

      return changed ? updated : prevTables;
    });
  }, [reservations, selectedDate]);

  // --- Push Notification Handlers ---
  // Contador para que dos notificaciones en el mismo milisegundo no
  // compartan id (rompería las keys de React en la lista).
  const notifSeq = useRef(0);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const addNotificationLog = (title: string, message: string, type: 'daily_reminder' | '15_min_before' | 'incoming_call' | 'system') => {
    const newNotif: NotificationLog = {
      id: `notif-${Date.now()}-${++notifSeq.current}`,
      timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      type,
      title,
      message,
      read: false
    };

    setNotifications(prev => [newNotif, ...prev]);

    // Banner flotante: reiniciar el temporizador para que el timeout de una
    // notificación anterior no borre antes de tiempo la más reciente.
    setBannerAlert({ title, msg: message, type });
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => {
      setBannerAlert(null);
      bannerTimer.current = null;
    }, 5000);
  };

  /** Cierra el aviso flotante ya, sin esperar a que se cumplan sus cinco segundos. */
  const cerrarBanner = () => {
    if (bannerTimer.current) {
      clearTimeout(bannerTimer.current);
      bannerTimer.current = null;
    }
    setBannerAlert(null);
  };

  const handleDismissNotification = (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  const handleClearAllNotifications = () => {
    setNotifications([]);
  };

  // --- Push Notification Simulators ---
  
  // 1. Daily Morning Reminder Simulation
  const handleSimulateDailyReminder = () => {
    const today = new Date().toISOString().split('T')[0];
    // Cuentan tanto las confirmadas (reciben recordatorio) como las
    // pendientes (se auto-confirman en la simulación).
    const todayBookings = reservations.filter(
      r => r.date === today && (r.status === 'confirmed' || r.status === 'pending')
    );

    if (todayBookings.length === 0) {
      addNotificationLog(
        "Recordatorios Diarios",
        "Proceso finalizado. No hay reservas pendientes de confirmar para el día de hoy.",
        'daily_reminder'
      );
      return;
    }

    // Auto update status to confirmed for simulated customers (y persistir)
    todayBookings
      .filter(r => r.status === 'pending')
      .forEach(r =>
        api.updateReservation(r.id, { status: 'confirmed' }).catch(err => console.error('confirm:', err))
      );
    setReservations(prev =>
      prev.map(r => r.date === today && r.status === 'pending' ? { ...r, status: 'confirmed' } : r)
    );

    addNotificationLog(
      "Recordatorios Diarios Enviados",
      `Se han enviado automáticamente ${todayBookings.length} mensajes SMS/WhatsApp de re-confirmación para el servicio de hoy.`,
      'daily_reminder'
    );
  };

  // 2. 15-Min Arrival Warning Simulation
  const handleSimulate15MinWarning = () => {
    const active = reservations.find(r => r.status === 'confirmed');
    
    if (!active) {
      addNotificationLog(
        "Alerta de Arribo",
        "No hay ninguna reserva confirmada pendiente para activar la alerta de 15 minutos.",
        '15_min_before'
      );
      return;
    }

    const tableAssigned = tables.find(t => t.id === active.tableId);
    addNotificationLog(
      "Llegada Inminente (15 min)",
      `El comensal ${active.customerName} (${active.pax} pax) está programado para llegar en 15 minutos. Su mesa asignada es la ${tableAssigned ? tableAssigned.name : 'Sin asignar'}.`,
      '15_min_before'
    );
  };

  // 3. Receive Incoming Reservation Phone Call Simulation
  const handleReceiveIncomingCall = () => {
    setIsCallOpen(true);
  };

  // --- Table Layout Event Handlers (Floor Plan Editor) ---
  // Cada cambio se refleja localmente al instante y se persiste en Supabase
  // (con debounce, porque el drag dispara updates continuos).
  const handleUpdateTable = (updatedTable: Table) => {
    setTables(prev => prev.map(t => t.id === updatedTable.id ? updatedTable : t));
    api.updateTableDebounced(updatedTable);
  };

  const handleAddTable = async (newTable: Table) => {
    try {
      const { id: _tempId, ...fields } = newTable;
      // Nace en la planta que se está mirando, que es donde el usuario cree
      // estar poniéndola.
      const created = await api.createTable({ ...fields, floorId: selectedFloorId });
      setTables(prev => [...prev, created]);
      addNotificationLog(
        "Plano Actualizado",
        `Se ha añadido la nueva mesa "${created.name}" (${created.seats} pax) y guardado en Supabase.`,
        'system'
      );
    } catch (err) {
      console.error('createTable:', err);
      alert('No se pudo guardar la mesa nueva en Supabase. Revisa la conexión.');
    }
  };

  const handleDeleteTable = async (tableId: string) => {
    try {
      await api.deleteTable(tableId);
    } catch (err) {
      console.error('deleteTable:', err);
      alert('No se pudo eliminar la mesa en Supabase. Revisa la conexión.');
      return;
    }
    setTables(prev => prev.filter(t => t.id !== tableId));
    // Also clear table assignment of active reservations on this table
    // (either the main table, or the fused secondary one)
    setReservations(prev =>
      prev.map(r => {
        if (r.tableId === tableId) return { ...r, tableId: '' };
        if (r.secondaryTableId === tableId) return { ...r, secondaryTableId: undefined };
        return r;
      })
    );
    addNotificationLog(
      "Plano Actualizado",
      "Se ha eliminado la mesa del plano y de Supabase. Las reservas asignadas se han desvinculado.",
      'system'
    );
  };

  const handleUpdateDecoration = (updatedDec: Decoration) => {
    setDecorations(prev => prev.map(d => d.id === updatedDec.id ? updatedDec : d));
    // Con debounce, igual que las mesas: arrastrar dispara un update por píxel.
    api.updateDecorationDebounced(updatedDec);
  };

  const handleAddDecoration = async (newDec: Decoration) => {
    try {
      const { id: _tempId, ...campos } = newDec;
      const creada = await api.createDecoration({ ...campos, floorId: selectedFloorId });
      setDecorations(prev => [...prev, creada]);
      addNotificationLog(
        "Plano Actualizado",
        `Se ha añadido el elemento decorativo: "${creada.name}".`,
        'system'
      );
    } catch (err) {
      console.error('createDecoration:', err);
      alert('No se pudo guardar la decoración. Revisa la conexión.');
    }
  };

  const handleDeleteDecoration = async (decId: string) => {
    const antes = decorations;
    setDecorations(prev => prev.filter(d => d.id !== decId));
    try {
      await api.deleteDecoration(decId);
      addNotificationLog(
        "Plano Actualizado",
        "Se ha eliminado el elemento decorativo del plano.",
        'system'
      );
    } catch (err) {
      // Si el borrado no llega al servidor, devolverlo al plano: que
      // desaparezca de la pantalla y siga en la base es lo peor de los dos.
      console.error('deleteDecoration:', err);
      setDecorations(antes);
      alert('No se pudo eliminar la decoración. Revisa la conexión.');
    }
  };

  // --- Plantas del local ---

  const handleAddFloor = async () => {
    const nombre = prompt('Nombre de la planta nueva (ej. "Primera planta")');
    if (!nombre?.trim()) return;
    try {
      const creada = await api.createFloor(nombre.trim(), floors.length);
      setFloors(prev => [...prev, creada]);
      setSelectedFloorId(creada.id);
      addNotificationLog(
        'Planta Añadida',
        `"${creada.name}" está lista. Añade sus mesas y decoración con el modo edición.`,
        'system'
      );
    } catch (err) {
      console.error('createFloor:', err);
      alert('No se pudo crear la planta.');
    }
  };

  const handleRenameFloor = async (floor: api.Floor) => {
    const nombre = prompt('Nuevo nombre de la planta', floor.name);
    if (!nombre?.trim() || nombre.trim() === floor.name) return;
    try {
      const actualizada = await api.updateFloor(floor.id, { name: nombre.trim() });
      setFloors(prev => prev.map(f => (f.id === actualizada.id ? actualizada : f)));
    } catch (err) {
      console.error('updateFloor:', err);
      alert('No se pudo renombrar la planta.');
    }
  };

  const handleDeleteFloor = async (floor: api.Floor) => {
    if (floors.length <= 1) {
      alert('No se puede borrar la única planta del local.');
      return;
    }
    const enLaPlanta = tables.filter(t => (t.floorId ?? floors[0]?.id) === floor.id).length;
    const aviso = enLaPlanta
      ? `"${floor.name}" tiene ${enLaPlanta} mesa(s). No se borran: pasan a otra planta. ¿Sigo?`
      : `¿Borrar la planta "${floor.name}"?`;
    if (!confirm(aviso)) return;

    try {
      const r = await api.deleteFloor(floor.id);
      setFloors(prev => prev.filter(f => f.id !== floor.id));
      setSelectedFloorId(r.destino.id);
      await refreshFromServer();
      addNotificationLog(
        'Planta Eliminada',
        `"${floor.name}" ya no existe. Sus ${r.movidas.mesas} mesa(s) y ` +
          `${r.movidas.decoraciones} decoración(es) están ahora en "${r.destino.name}".`,
        'system'
      );
    } catch (err) {
      console.error('deleteFloor:', err);
      alert('No se pudo borrar la planta.');
    }
  };

  // --- Menu / Carta Handlers (Airtable como única BD) ---
  const handleCreateDish = async (dish: Omit<Dish, 'id'>) => {
    try {
      const created = await api.createDish(dish);
      setMenu(prev => [...prev, created]);
      addNotificationLog(
        "Carta Actualizada",
        `Se añadió "${created.name}" a la carta. Ya disponible para el agente de voz y WhatsApp.`,
        'system'
      );
    } catch (err) {
      console.error('createDish:', err);
      alert('No se pudo guardar el plato en Supabase. Revisa la conexión.');
    }
  };

  const handleUpdateDish = async (id: string, patch: Partial<Dish>) => {
    try {
      const updated = await api.updateDish(id, patch);
      setMenu(prev => prev.map(d => d.id === id ? updated : d));
      addNotificationLog(
        "Carta Actualizada",
        `Se actualizó "${updated.name}" en la carta.`,
        'system'
      );
    } catch (err) {
      console.error('updateDish:', err);
      alert('No se pudo actualizar el plato en Supabase. Revisa la conexión.');
    }
  };

  const handleDeleteDish = async (id: string) => {
    const dish = menu.find(d => d.id === id);
    try {
      await api.deleteDish(id);
    } catch (err) {
      console.error('deleteDish:', err);
      alert('No se pudo eliminar el plato en Supabase. Revisa la conexión.');
      return;
    }
    setMenu(prev => prev.filter(d => d.id !== id));
    addNotificationLog(
      "Carta Actualizada",
      `Se eliminó "${dish ? dish.name : 'un plato'}" de la carta.`,
      'system'
    );
  };

  // --- Reservation Booking Handlers ---
  const handleSelectTable = (tableId: string) => {
    setSelectedTableId(tableId);
    setIsBookingModalOpen(true);
  };

  const handleSaveReservation = async (resData: Omit<Reservation, 'id' | 'createdAt'> & { id?: string }) => {
    try {
      if (resData.id) {
        // Edit existing reservation
        const { id, ...fields } = resData;
        const updated = await api.updateReservation(id, fields);
        setReservations(prev => prev.map(r => r.id === id ? updated : r));

        addNotificationLog(
          "Reserva Modificada",
          `Se actualizaron los datos de la reserva de ${resData.customerName} (${resData.pax} pax).`,
          'system'
        );
      } else {
        // Create new reservation (queda registrada en Supabase, y el cliente
        // se da de alta/actualiza en la tabla Clientes automáticamente)
        const created = await api.createReservation(resData);
        setReservations(prev => [...prev, created]);

        addNotificationLog(
          "Nueva Reserva Creada",
          `Se agendó la mesa para ${resData.customerName} (${resData.pax} pax) el día ${resData.date} a las ${resData.time} hrs.`,
          'system'
        );
      }
    } catch (err: any) {
      console.error('saveReservation:', err);
      addNotificationLog(
        'Reserva no guardada',
        err?.message || 'No se pudo guardar la reserva.',
        'system'
      );
      // El modal es quien tiene que decidir qué hacer con el fallo (quedarse
      // abierto, enseñar el motivo real que dio el servidor junto al
      // formulario) — por eso se relanza en vez de tragárselo aquí. Antes se
      // cerraba la ventana igual y el aviso llegaba con el formulario ya
      // desaparecido, sin sitio donde corregir nada.
      throw err;
    }
  };

  const handleCancelReservation = (resId: string) => {
    const resToCancel = reservations.find(r => r.id === resId);
    setReservations(prev => prev.map(r => r.id === resId ? { ...r, status: 'cancelled' } : r));
    api.updateReservation(resId, { status: 'cancelled' }).catch(err => console.error('cancel:', err));

    if (resToCancel) {
      addNotificationLog(
        "Reserva Cancelada",
        `La reserva a nombre de ${resToCancel.customerName} fue cancelada. La mesa quedó liberada.`,
        'system'
      );
    }
  };

  const handleSeatedReservation = (resId: string) => {
    const seatTime = new Date().toISOString();
    const existing = reservations.find(r => r.id === resId);
    const seatedAt = existing?.seatedAt || seatTime;
    const duration = existing?.customDurationMinutes || defaultSeatedDuration;

    setReservations(prev => prev.map(r => r.id === resId ? {
      ...r,
      status: 'seated',
      seatedAt,
      customDurationMinutes: duration
    } : r));
    api.updateReservation(resId, { status: 'seated', seatedAt, customDurationMinutes: duration })
      .catch(err => console.error('seated:', err));

    if (existing) {
      addNotificationLog(
        "Comensal Sentado",
        `El grupo de ${existing.customerName} (${existing.pax} pax) ya está en servicio. Mesa marcada como ocupada con un límite de ${duration} minutos.`,
        'system'
      );
    }
  };

  const handleCompleteReservation = (resId: string) => {
    setReservations(prev => prev.map(r => r.id === resId ? { ...r, status: 'completed' } : r));
    api.updateReservation(resId, { status: 'completed' }).catch(err => console.error('complete:', err));
    const res = reservations.find(r => r.id === resId);

    if (res) {
      addNotificationLog(
        "Servicio Completado",
        `La mesa de ${res.customerName} finalizó su comida. La mesa ha sido liberada y limpiada para futuros comensales.`,
        'system'
      );
    }
  };

  /**
   * Limpia lo local y recarga desde el servidor.
   *
   * Ya no restaura la decoración por defecto: desde que el plano vive en
   * Supabase, "restaurar" habría significado borrar el plano real del
   * restaurante, que es un destrozo, no un reinicio. Lo único local que queda
   * son las notificaciones.
   */
  const handleResetDefaults = () => {
    if (confirm('¿Vaciar el historial de notificaciones y recargar los datos desde Supabase? (El plano, las mesas y las reservas NO se tocan.)')) {
      setNotifications([]);
      refreshFromServer(false);
      addNotificationLog("Sistema Resincronizado", "Datos recargados desde Supabase.", 'system');
    }
  };

  // Find active reservation for current selected table (if any)
  const getActiveReservationForSelectedTable = (): Reservation | null => {
    if (!selectedTableId) return null;
    const active = reservations.find(
      r => ocupaMesa(r, selectedTableId) && r.date === selectedDate && r.status !== 'completed' && r.status !== 'cancelled'
    );
    return active || null;
  };

  // Nombre del local (puede cambiarse desde la pestaña Configuración)
  const [restaurantName, setRestaurantName] = useState(session.restaurant.nombre);

  // Quick stats calculation
  //
  // El estado guardado de una mesa (`t.status`) no lleva fecha: describe el
  // servicio de HOY. Contarlo tal cual hacía que, al mirar cualquier otro día
  // del calendario, aparecieran mesas ocupadas que en realidad lo estaban hace
  // días. Para el resto de fechas, lo único que ocupa una mesa es una reserva.
  const hoyISO = new Date().toISOString().split('T')[0];

  // Las reservas del turno que se está mirando. Un servicio no dice nada del
  // otro: la mesa reservada a las dos de la tarde está libre para la cena.
  const reservasDelTurno = reservations.filter(r => esDelTurno(r, selectedShift));

  // Qué planta se está mirando. Lo que no tiene planta asignada cae en la
  // primera: es lo que había antes de que existieran los pisos.
  const plantaPorDefecto = floors[0]?.id ?? null;
  const plantaActiva = selectedFloorId ?? plantaPorDefecto;
  const enLaPlanta = <T extends { floorId?: string | null }>(x: T) =>
    (x.floorId ?? plantaPorDefecto) === plantaActiva;

  const mesasDeLaPlanta = tables.filter(enLaPlanta);
  const decoracionesDeLaPlanta = decorations.filter(enLaPlanta);

  const estadoMesaEnFecha = (t: Table): TableStatus => {
    if (t.status === 'out_of_service') return 'out_of_service';
    const conReserva = reservasDelTurno.some(
      r => ocupaMesa(r, t.id) && r.date === selectedDate && estaViva(r)
    );
    if (conReserva) return 'reserved';
    return selectedDate === hoyISO ? t.status : 'free';
  };

  // Las cuentas son de la planta que se mira: al mirar la terraza no interesa
  // cuántas mesas hay libres en el piso de arriba.
  const totalTables = mesasDeLaPlanta.length;
  const occupiedTablesCount = mesasDeLaPlanta.filter(t => estadoMesaEnFecha(t) === 'occupied').length;
  const reservedTablesCount = mesasDeLaPlanta.filter(t => estadoMesaEnFecha(t) === 'reserved').length;
  const freeTablesCount = mesasDeLaPlanta.filter(t => estadoMesaEnFecha(t) === 'free').length;

  return (
    <div className="min-h-screen bg-brand-bg text-brand-text font-sans overflow-x-hidden flex flex-col">
      
      {/* Heads-up Floating Push Notification Banner Alert */}
      <AnimatePresence>
        {bannerAlert && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.9 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-md px-4 pointer-events-none"
          >
            {/* Sin `pointer-events-auto`: el aviso no tiene nada que pulsar, y
                al capturar el ratón dejaba muerta la barra de arriba durante
                los cinco segundos que dura. Cambiar la fecha y querer cambiar
                el turno justo después es lo más normal del mundo. */}
            <div className="bg-brand-surface-high border-2 border-brand-primary rounded-xl p-4 shadow-2xl flex gap-3">
              <div className="mt-0.5 shrink-0 bg-brand-primary/10 p-2 rounded-lg border border-brand-primary/20">
                {bannerAlert.type === 'incoming_call' ? (
                  <PhoneCall className="w-5 h-5 text-brand-secondary animate-pulse" />
                ) : bannerAlert.type === '15_min_before' ? (
                  <Clock className="w-5 h-5 text-brand-tertiary" />
                ) : (
                  <Bell className="w-5 h-5 text-brand-primary" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-sans font-bold text-xs text-brand-text uppercase tracking-wider">
                  {bannerAlert.title}
                </h4>
                <p className="text-xs text-brand-muted mt-1 leading-relaxed">
                  {bannerAlert.msg}
                </p>
              </div>

              {/* Ver y Cerrar. Antes había que esperar cinco segundos a que se
                  fuera solo, que es justo lo que molesta de un aviso. */}
              <div className="flex flex-col gap-1 shrink-0 self-center pointer-events-auto">
                <button
                  onClick={() => {
                    cerrarBanner();
                    if (!isNotificationsOpen) handleToggleNotifications();
                  }}
                  className="bg-brand-primary/15 hover:bg-brand-primary/25 text-brand-primary border border-brand-primary/30 rounded-md px-2.5 py-1 text-[10px] font-mono font-bold transition-colors cursor-pointer"
                  title="Abrir el centro de notificaciones"
                >
                  VER
                </button>
                <button
                  onClick={cerrarBanner}
                  className="bg-brand-surface hover:bg-brand-outline/40 text-brand-muted border border-brand-outline rounded-md px-2.5 py-1 text-[10px] font-mono font-bold transition-colors cursor-pointer"
                  title="Cerrar el aviso"
                >
                  CERRAR
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Top Navigation Bar */}
      <header className="border-b border-brand-outline bg-brand-surface-low/80 backdrop-blur sticky top-0 z-40 px-6 py-3 flex flex-col md:flex-row gap-3 md:gap-0 items-center justify-between">
        <div className="flex items-center gap-3">
          <CiraWordmark tamano="md" />
          <div className="w-px h-8 bg-brand-outline" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="font-display text-xl leading-none text-brand-text tracking-wide truncate">
              {restaurantName}
            </h1>
            <p className="text-[11px] text-brand-muted leading-none mt-1 truncate">
              {session.user.email}
            </p>
          </div>
          {/* Probar a Cira: voz (solo en la demo pública) y texto */}
          <div className="flex items-center gap-2 ml-2">
            {api.ES_DEMO && (
              <button
                onClick={() => setIsVozOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-primary text-brand-surface text-xs font-bold hover:bg-brand-primary/90 cursor-pointer"
              >
                <Mic className="w-4 h-4" aria-hidden="true" /> Llamar a Cira
              </button>
            )}
            <button
              onClick={() => setIsCallOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-brand-outline text-brand-text text-xs hover:bg-brand-surface-high cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" /> Escribir a Cira
            </button>
          </div>
        </div>

        {/* Central Real-time Clock & Date Control */}
        <div className="flex items-center gap-3 bg-brand-surface-high border border-brand-outline px-4 py-2 rounded-2xl shadow-sm text-xs font-sans">
          {/* Real-time Clock */}
          <div className="flex items-center gap-2 border-r border-brand-outline/60 pr-3">
            <Clock className="w-4 h-4 text-brand-primary animate-pulse" />
            <span className="font-mono font-bold text-brand-text tracking-wider text-[13px] tabular-nums">
              {currentTime.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
            {/* Estado de sincronización con el servidor. Sin conexión se dice
                con icono y texto, no solo con un punto rojo. */}
            {apiError ? (
              <span
                role="alert"
                className="flex items-center gap-1 text-[10px] font-semibold text-brand-danger"
                title={`Sin conexión con el servidor: ${apiError}`}
              >
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" /> Sin conexión
              </span>
            ) : (
              <span
                className={`w-2 h-2 rounded-full ${isLoaded ? 'bg-brand-success' : 'bg-brand-tertiary animate-pulse'}`}
                title={isLoaded ? 'Sincronizado con el servidor' : 'Conectando con el servidor…'}
              />
            )}
          </div>

          {/* Date Control (Input selector + labels) */}
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                addNotificationLog(
                  "Fecha Cambiada",
                  `Has cambiado la vista del sistema al ${new Date(e.target.value + 'T00:00:00').toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.`,
                  'system'
                );
              }}
              className="bg-brand-surface border border-brand-outline hover:border-brand-primary/40 rounded-lg px-2 py-0.5 text-xs font-mono font-bold text-brand-text focus:outline-none focus:ring-1 focus:ring-brand-primary/50 transition-all cursor-pointer"
            />
            {/* Quick Button to return to today's date */}
            {selectedDate !== new Date().toISOString().split('T')[0] && (
              <button
                onClick={() => {
                  const todayStr = new Date().toISOString().split('T')[0];
                  setSelectedDate(todayStr);
                  addNotificationLog(
                    "Retorno a Hoy",
                    "La vista del plano ha vuelto al día de hoy.",
                    'system'
                  );
                }}
                className="bg-brand-primary/10 hover:bg-brand-primary/20 text-brand-primary border border-brand-primary/25 rounded-lg px-2 py-0.5 text-[9px] font-mono font-bold transition-all cursor-pointer"
                title="Volver a Hoy"
              >
                HOY
              </button>
            )}

            {/* Turno: un día son dos servicios distintos, y mezclarlos hace que
                el plano enseñe como ocupadas mesas que están libres. */}
            <div className="flex bg-brand-surface border border-brand-outline rounded-lg p-0.5 ml-1">
              {(['comida', 'cena', 'dia'] as VistaTurno[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setSelectedShift(t)}
                  className={`px-2 py-0.5 rounded-md text-[9px] font-mono font-bold transition-colors cursor-pointer ${
                    selectedShift === t
                      ? 'bg-brand-primary/20 text-brand-primary'
                      : 'text-brand-muted hover:text-brand-text'
                  }`}
                  title={`Ver el plano de: ${ETIQUETA_TURNO[t]}`}
                >
                  {t === 'dia' ? 'TODO' : ETIQUETA_TURNO[t].toUpperCase()}
                </button>
              ))}
            </div>

            {/* Planta del local. Solo aparece si hay más de una: en un local de
                una sola planta, un selector con una opción es ruido. */}
            {floors.length > 1 && (
              <select
                value={plantaActiva ?? ''}
                onChange={(e) => setSelectedFloorId(e.target.value)}
                title="Planta del local"
                className="ml-1 bg-brand-surface border border-brand-outline hover:border-brand-primary/40 rounded-lg px-2 py-0.5 text-[10px] font-mono font-bold text-brand-text focus:outline-none cursor-pointer"
              >
                {floors.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Navigation Selector */}
        <div className="flex items-center gap-3">
          <div className="flex bg-brand-surface border border-brand-outline rounded-lg p-1 text-xs">
            <button
              onClick={() => setActiveTab('floor')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'floor'
                  ? 'bg-brand-primary text-brand-surface font-bold shadow'
                  : 'text-brand-muted hover:text-brand-text'
              }`}
            >
              <Layers className="w-4 h-4" />
              Plano de Mesas
            </button>
            <button
              onClick={() => setActiveTab('calendar')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'calendar'
                  ? 'bg-brand-primary text-brand-surface font-bold shadow'
                  : 'text-brand-muted hover:text-brand-text'
              }`}
            >
              <Calendar className="w-4 h-4" />
              Calendario &amp; Agenda
            </button>
            <button
              onClick={() => setActiveTab('menu')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'menu'
                  ? 'bg-brand-primary text-brand-surface font-bold shadow'
                  : 'text-brand-muted hover:text-brand-text'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              Ver Carta
            </button>
            <button
              onClick={() => setActiveTab('customers')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'customers'
                  ? 'bg-brand-primary text-brand-surface font-bold shadow'
                  : 'text-brand-muted hover:text-brand-text'
              }`}
            >
              <Users className="w-4 h-4" />
              Clientes
            </button>
            <button
              onClick={() => setActiveTab('settings')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'settings'
                  ? 'bg-brand-primary text-brand-surface font-bold shadow'
                  : 'text-brand-muted hover:text-brand-text'
              }`}
            >
              <SettingsIcon className="w-4 h-4" />
              Configuración
            </button>
          </div>

          {/* Campanita / Notification dropdown button */}
          <div className="relative border-l border-brand-outline pl-4 flex items-center">
            <button
              onClick={handleToggleNotifications}
              className={`p-2 rounded-xl border border-brand-outline hover:border-brand-primary/40 bg-brand-surface hover:bg-brand-surface-high transition-all text-brand-text relative cursor-pointer ${
                isNotificationsOpen ? 'ring-2 ring-brand-primary/30 border-brand-primary text-brand-primary' : ''
              }`}
              title="Notificaciones"
            >
              <Bell className={`w-5 h-5 ${notifications.some(n => !n.read) ? 'animate-bounce' : ''}`} />
              {notifications.some(n => !n.read) && (
                <span className="absolute -top-1 -right-1 bg-brand-secondary text-brand-text text-[9px] font-bold px-1.5 py-0.5 rounded-full border border-brand-bg leading-none shadow-md">
                  {notifications.filter(n => !n.read).length}
                </span>
              )}
            </button>
            
            {/* Dropdown Menu */}
            <AnimatePresence>
              {isNotificationsOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-12 z-50 w-80 shadow-2xl"
                >
                  <NotificationCenter
                    notifications={notifications}
                    onDismiss={handleDismissNotification}
                    onClearAll={handleClearAllNotifications}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Configuration & Simulators Dropdown Button */}
          <div className="relative border-l border-brand-outline pl-4 flex items-center">
            <button
              onClick={handleToggleConfigDropdown}
              className={`p-2 rounded-xl border border-brand-outline hover:border-brand-primary/40 bg-brand-surface hover:bg-brand-surface-high transition-all text-brand-text relative cursor-pointer ${
                isConfigDropdownOpen ? 'ring-2 ring-brand-primary/30 border-brand-primary text-brand-primary' : ''
              }`}
              title="Ajustes y Simuladores"
            >
              <SlidersHorizontal className="w-5 h-5" />
            </button>
            
            {/* Dropdown Menu for Configuration & Simulators */}
            <AnimatePresence>
              {isConfigDropdownOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-12 z-50 w-80 bg-brand-surface border border-brand-outline rounded-2xl p-4 shadow-2xl space-y-4 text-left"
                >
                  <div className="border-b border-brand-outline pb-2">
                    <h3 className="font-display leading-none text-lg text-brand-text uppercase tracking-[0.1em] flex items-center gap-1.5">
                      <SlidersHorizontal className="w-4 h-4 text-brand-primary" />
                      Configuración y Simuladores
                    </h3>
                    <p className="text-[10px] text-brand-muted mt-0.5">Controla las alertas y el plano del sistema.</p>
                  </div>

                  {/* Config Options section */}
                  <div className="space-y-2">
                    <h4 className="text-[10px] uppercase font-mono text-brand-muted font-bold tracking-wider">Configuración</h4>
                    
                    {/* Edit mode toggle option inside dropdown */}
                    <div className="flex items-center justify-between p-2.5 bg-brand-surface-high border border-brand-outline rounded-xl">
                      <span className="text-xs font-medium text-brand-text">Modo Edición Plano</span>
                      <button
                        onClick={() => {
                          setIsEditMode(!isEditMode);
                          addNotificationLog(
                            isEditMode ? "Modo Lectura Activo" : "Modo Edición Activo",
                            isEditMode ? "El plano ahora está guardado." : "Ahora puedes arrastrar las mesas en el plano y modificar sus propiedades.",
                            'system'
                          );
                        }}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          isEditMode ? 'bg-brand-primary' : 'bg-brand-surface border-brand-outline'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-brand-text shadow ring-0 transition duration-200 ease-in-out ${
                            isEditMode ? 'translate-x-4 bg-brand-surface' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Plantas del local. Un restaurante de dos pisos tiene dos
                        planos distintos, no uno con todo mezclado. */}
                    <div className="p-2.5 bg-brand-surface-high border border-brand-outline rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-brand-text">Plantas del local</span>
                        <button
                          onClick={handleAddFloor}
                          className="text-[10px] font-mono font-bold text-brand-primary hover:underline cursor-pointer"
                        >
                          + AÑADIR
                        </button>
                      </div>
                      {floors.map((f) => {
                        const mesasAqui = tables.filter(
                          (t) => (t.floorId ?? plantaPorDefecto) === f.id
                        ).length;
                        return (
                          <div key={f.id} className="flex items-center gap-1.5 text-[11px]">
                            <button
                              onClick={() => setSelectedFloorId(f.id)}
                              className={`flex-1 text-left truncate px-1.5 py-1 rounded cursor-pointer transition-colors ${
                                plantaActiva === f.id
                                  ? 'bg-brand-primary/15 text-brand-primary font-bold'
                                  : 'text-brand-muted hover:text-brand-text'
                              }`}
                            >
                              {f.name}
                              <span className="ml-1.5 font-mono text-[9px] opacity-70">
                                {mesasAqui} mesa{mesasAqui === 1 ? '' : 's'}
                              </span>
                            </button>
                            <button
                              onClick={() => handleRenameFloor(f)}
                              title="Renombrar"
                              className="p-1 text-brand-muted hover:text-brand-primary cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            {floors.length > 1 && (
                              <button
                                onClick={() => handleDeleteFloor(f)}
                                title="Borrar (las mesas pasan a otra planta)"
                                className="p-1 text-brand-muted hover:text-brand-danger cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Tolerance Checker Option */}
                    <div className="flex items-center justify-between p-2.5 bg-brand-surface-high border border-brand-outline rounded-xl">
                      <div className="flex flex-col">
                        <span className="text-xs font-medium text-brand-text">Tolerancia Reserva (15 min)</span>
                        <span className="text-[9px] text-brand-muted">Libera citas atrasadas</span>
                      </div>
                      <button
                        onClick={() => {
                          setIsToleranceEnabled(!isToleranceEnabled);
                          addNotificationLog(
                            !isToleranceEnabled ? "Tolerancia Activada" : "Tolerancia Desactivada",
                            !isToleranceEnabled 
                              ? "Las reservas sin sentar se liberarán automáticamente pasados 15 minutos de su hora."
                              : "Las reservas ya no se cancelarán automáticamente después de 15 minutos de retraso.",
                            'system'
                          );
                        }}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          isToleranceEnabled ? 'bg-brand-primary' : 'bg-brand-surface border-brand-outline'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-brand-text shadow ring-0 transition duration-200 ease-in-out ${
                            isToleranceEnabled ? 'translate-x-4 bg-brand-surface' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Default Seated Table Duration Option */}
                    <div className="p-2.5 bg-brand-surface-high border border-brand-outline rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-brand-text">Límite por Defecto en Mesa</span>
                        <select
                          value={defaultSeatedDuration}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDefaultSeatedDuration(val);
                            addNotificationLog(
                              "Límite de Ocupación Cambiado",
                              `El límite por defecto para mesas ocupadas se estableció en ${val} minutos.`,
                              'system'
                            );
                          }}
                          className="bg-brand-surface border border-brand-outline text-brand-text text-[11px] rounded px-1.5 py-0.5 focus:outline-none focus:border-brand-primary cursor-pointer font-sans"
                        >
                          <option value={15}>15 minutos</option>
                          <option value={30}>30 minutos</option>
                          <option value={60}>1 hora</option>
                          <option value={90}>1.5 horas</option>
                          <option value={120}>2 horas</option>
                          <option value={150}>2.5 horas</option>
                          <option value={180}>3 horas</option>
                          <option value={240}>4 horas</option>
                        </select>
                      </div>
                      <span className="text-[9px] text-brand-muted block">Tiempo sugerido para liberar mesas automáticamente tras sentarse.</span>
                    </div>

                    {/* PDF upload option */}
                    <div className="p-2.5 bg-brand-surface-high border border-brand-outline rounded-xl space-y-2">
                      <span className="text-[10px] uppercase font-mono text-brand-muted block font-bold">Carta Digital (PDF)</span>
                      {pdfFile ? (
                        <div className="flex items-center justify-between gap-1.5 min-w-0 bg-brand-surface border border-brand-outline p-2 rounded-lg text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-brand-primary shrink-0" />
                            <span className="font-mono text-brand-text truncate font-bold">{pdfFileName}</span>
                          </div>
                          <button
                            type="button"
                            onClick={handlePdfRemove}
                            className="text-brand-danger hover:text-brand-danger font-sans font-bold text-[10px] shrink-0 cursor-pointer ml-1"
                          >
                            Quitar
                          </button>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center border border-dashed border-brand-outline hover:border-brand-primary/40 rounded-lg p-2.5 bg-brand-surface hover:bg-brand-surface/80 transition-colors cursor-pointer text-center">
                          <Upload className="w-4 h-4 text-brand-primary mb-1" />
                          <span className="text-[10px] font-sans font-bold text-brand-text">Cargar archivo .pdf</span>
                          <span className="text-[8px] text-brand-muted mt-0.5">Sube el menú oficial</span>
                          <input
                            type="file"
                            accept=".pdf"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                if (file.type !== 'application/pdf') {
                                  alert('Por favor, selecciona un archivo PDF válido.');
                                  return;
                                }
                                if (file.size > 4.5 * 1024 * 1024) {
                                  alert('El archivo es demasiado grande (máximo 4.5MB). Sube un PDF más optimizado.');
                                  return;
                                }
                                const reader = new FileReader();
                                reader.onload = (event) => {
                                  if (event.target?.result && typeof event.target.result === 'string') {
                                    handlePdfUpload(event.target.result, file.name);
                                    setActiveTab('menu');
                                    setIsConfigDropdownOpen(false);
                                  }
                                };
                                reader.readAsDataURL(file);
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  {/* Simulator Options section */}
                  <div className="space-y-2.5">
                    <h4 className="text-[10px] uppercase font-mono text-brand-muted font-bold tracking-wider">Simuladores Push &amp; Voz</h4>
                    
                    {/* Daily reminder confirmation sender */}
                    <button
                      onClick={handleSimulateDailyReminder}
                      className="w-full flex items-center justify-between p-2.5 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline hover:border-brand-primary/30 rounded-xl transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="bg-brand-primary/10 p-1.5 rounded-lg border border-brand-primary/20">
                          <Mail className="w-4 h-4 text-brand-primary" />
                        </div>
                        <div>
                          <h4 className="font-sans font-bold text-xs text-brand-text group-hover:text-brand-primary transition-colors">Recordatorios Diarios</h4>
                          <p className="text-[9px] text-brand-muted">Reconfirmación SMS/WhatsApp</p>
                        </div>
                      </div>
                      <span className="text-[9px] font-mono text-brand-primary font-bold shrink-0">Enviar</span>
                    </button>

                    {/* 15 min before alert trigger */}
                    <button
                      onClick={handleSimulate15MinWarning}
                      className="w-full flex items-center justify-between p-2.5 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline hover:border-brand-tertiary/30 rounded-xl transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="bg-brand-tertiary/10 p-1.5 rounded-lg border border-brand-tertiary/20">
                          <Clock className="w-4 h-4 text-brand-tertiary" />
                        </div>
                        <div>
                          <h4 className="font-sans font-bold text-xs text-brand-text group-hover:text-brand-tertiary transition-colors">Arribo Inminente</h4>
                          <p className="text-[9px] text-brand-muted">Aviso de llegada en 15m</p>
                        </div>
                      </div>
                      <span className="text-[9px] font-mono text-brand-tertiary font-bold shrink-0">Ejecutar</span>
                    </button>

                    {/* Incoming Voice call simulator button */}
                    <button
                      onClick={() => {
                        handleReceiveIncomingCall();
                        setIsConfigDropdownOpen(false); // Close dropdown to view simulator overlay
                      }}
                      className="w-full flex items-center justify-between p-2.5 bg-brand-secondary/10 hover:bg-brand-secondary/20 border border-brand-secondary/30 rounded-xl transition-all text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="bg-brand-secondary/20 p-1.5 rounded-lg border border-brand-secondary/30">
                          <PhoneCall className="w-4 h-4 text-brand-secondary" />
                        </div>
                        <div>
                          <h4 className="font-sans font-bold text-xs text-brand-text">Escribir a Cira</h4>
                          <p className="text-[9px] text-brand-muted">Haz de cliente: agente real, reserva real</p>
                        </div>
                      </div>
                      <span className="text-[9px] font-mono text-brand-secondary font-bold animate-pulse shrink-0">
                        Ring!
                      </span>
                    </button>
                  </div>

                  {/* Reset Defaults button */}
                  <div className="pt-2 border-t border-brand-outline flex justify-between items-center text-[10px] text-brand-muted/70">
                    <span>Restablecer sistema:</span>
                    <button
                      onClick={() => {
                        handleResetDefaults();
                        setIsConfigDropdownOpen(false);
                      }}
                      className="hover:text-brand-secondary underline cursor-pointer flex items-center gap-0.5"
                    >
                      <RotateCcw className="w-3 h-3" /> Restaurar por defecto
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Cerrar sesión */}
          <div className="relative border-l border-brand-outline pl-4 flex items-center">
            <button
              onClick={() => {
                if (confirm('¿Cerrar sesión en este restaurante?')) onLogout();
              }}
              className="p-2 rounded-xl border border-brand-outline hover:border-brand-secondary/40 bg-brand-surface hover:bg-brand-surface-high transition-all text-brand-muted hover:text-brand-secondary cursor-pointer"
              title="Cerrar sesión"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Core View Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        
        {/* Left Side: Operations Sidebar & Simulators Panel (lg:span-3) */}
        <div className="lg:col-span-3 flex flex-col gap-6">
          
          {/* Quick Metrics Dashboard Card */}
          <div className="bg-brand-surface border border-brand-outline rounded-2xl p-4 space-y-4">
            <h3 className="font-display leading-none text-lg text-brand-text uppercase tracking-[0.1em]">
              Estado de Ocupación
            </h3>
            
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="bg-brand-surface-low border border-brand-outline p-2.5 rounded-xl">
                <span className="text-[9px] uppercase font-mono text-brand-muted block">Mesas Libres</span>
                <strong className="text-brand-text text-3xl font-display mt-1 block">{freeTablesCount}</strong>
              </div>
              <div className="bg-brand-surface-low border border-brand-outline p-2.5 rounded-xl">
                <span className="text-[9px] uppercase font-mono text-brand-muted block">Ocupadas</span>
                <strong className="text-brand-primary text-3xl font-display mt-1 block">{occupiedTablesCount}</strong>
              </div>
              <div className="bg-brand-surface-low border border-brand-outline p-2.5 rounded-xl">
                <span className="text-[9px] uppercase font-mono text-brand-muted block">Reservadas</span>
                <strong className="text-brand-tertiary text-3xl font-display mt-1 block">{reservedTablesCount}</strong>
              </div>
              <div className="bg-brand-surface-low border border-brand-outline p-2.5 rounded-xl">
                <span className="text-[9px] uppercase font-mono text-brand-muted block">Capacidad</span>
                <strong className="text-brand-text text-3xl font-display mt-1 block">{totalTables}</strong>
              </div>
            </div>

            {/* Quick action: Book a table manually */}
            <button
              onClick={() => {
                // Find first free table
                const freeT = tables.find(t => t.status === 'free');
                if (freeT) {
                  handleSelectTable(freeT.id);
                } else {
                  alert('Todas las mesas están ocupadas. Puedes liberar alguna o añadir más mesas en el switch "Editar Plano" superior.');
                }
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline text-brand-text font-sans font-bold text-xs rounded-xl cursor-pointer transition-colors"
            >
              <PlusCircle className="w-4.5 h-4.5 text-brand-primary" />
              Nueva Reserva Rápida
            </button>
          </div>

          <AgendaDelDia
            reservations={reservations}
            tables={tables}
            selectedDate={selectedDate}
            selectedShift={selectedShift}
            onEditReservation={(res) => {
              setEditingReservation(res);
              setSelectedTableId(res.tableId || null);
              setIsBookingModalOpen(true);
            }}
          />
        </div>

        {/* Center: Main View Area (FloorPlan / CalendarView) (lg:span-9) */}
        <div className="lg:col-span-9 flex flex-col gap-6">
          {activeTab === 'floor' ? (
            <div className="flex-1 h-full min-h-[450px]">
              <FloorPlan
                tables={mesasDeLaPlanta}
                reservations={reservasDelTurno}
                selectedTableId={selectedTableId}
                onSelectTable={handleSelectTable}
                isEditMode={isEditMode}
                onUpdateTable={handleUpdateTable}
                onAddTable={handleAddTable}
                onDeleteTable={handleDeleteTable}
                decorations={decoracionesDeLaPlanta}
                onUpdateDecoration={handleUpdateDecoration}
                onAddDecoration={handleAddDecoration}
                onDeleteDecoration={handleDeleteDecoration}
                selectedDate={selectedDate}
                currentTime={currentTime}
                isToleranceEnabled={isToleranceEnabled}
                defaultSeatedDuration={defaultSeatedDuration}
                onEditReservation={(res) => {
                  setEditingReservation(res);
                  setSelectedTableId(res.tableId || null);
                  setIsBookingModalOpen(true);
                }}
              />
            </div>
          ) : activeTab === 'calendar' ? (
            <div className="flex-1 h-full min-h-[450px]">
              <CalendarView
                reservations={reservations}
                tables={tables}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                onEditReservation={(res) => {
                  setEditingReservation(res);
                  setSelectedTableId(res.tableId || null);
                  setIsBookingModalOpen(true);
                }}
                onCancelReservation={handleCancelReservation}
                onSeatedReservation={handleSeatedReservation}
                onCompleteReservation={handleCompleteReservation}
              />
            </div>
          ) : activeTab === 'menu' ? (
            <div className="flex-1 h-full min-h-[450px]">
              <MenuView
                menu={menu}
                onCreateDish={handleCreateDish}
                onUpdateDish={handleUpdateDish}
                onDeleteDish={handleDeleteDish}
                pdfFile={pdfFile}
                pdfFileName={pdfFileName}
                onPdfUpload={handlePdfUpload}
                onPdfRemove={handlePdfRemove}
              />
            </div>
          ) : activeTab === 'customers' ? (
            <div className="flex-1 h-full min-h-[450px]">
              <CustomersView customers={customers} />
            </div>
          ) : (
            <div className="flex-1 h-full min-h-[450px]">
              <SettingsView
                onNotify={(titulo, msg) => addNotificationLog(titulo, msg, 'system')}
                onRestaurantRenamed={setRestaurantName}
                onHorarioGuardado={() => refreshFromServer(true)}
                theme={theme}
                onThemeChange={onThemeChange}
              />
            </div>
          )}
        </div>

      </main>

      {/* Popups Overlays */}
      
      {/* 1. Reservation Modal Details Form */}
      <ReservationModal
        isOpen={isBookingModalOpen}
        onClose={() => {
          setIsBookingModalOpen(false);
          setSelectedTableId(null);
          setEditingReservation(null);
        }}
        table={tables.find(t => t.id === selectedTableId) || null}
        activeReservation={editingReservation ?? getActiveReservationForSelectedTable()}
        reservations={reservations}
        tables={mesasDeLaPlanta}
        turnos={turnos}
        defaultSeatedDuration={defaultSeatedDuration}
        fechaPorDefecto={selectedDate}
        onSaveReservation={handleSaveReservation}
        onCancelReservation={handleCancelReservation}
        onSeatedReservation={handleSeatedReservation}
        onCompleteReservation={handleCompleteReservation}
      />

      {/* 2. Telefonía AI Calling Simulator Screen (agente real sobre Claude) */}
      <LlamadaWeb
        isOpen={isVozOpen}
        onClose={() => setIsVozOpen(false)}
        onTerminada={() => refreshFromServer(false)}
        onAbrirTexto={() => {
          setIsVozOpen(false);
          setIsCallOpen(true);
        }}
      />

      <CallSimulator
        isOpen={isCallOpen}
        restaurantName={restaurantName}
        onClose={() => setIsCallOpen(false)}
        onReservationCreated={() => {
          // El agente ya creó la reserva en Supabase; refrescamos el plano.
          refreshFromServer(false);
        }}
        onAddNotification={addNotificationLog}
      />

    </div>
  );
}

/**
 * Raíz de la app: gestiona la sesión. Sin token válido muestra el login; con
 * sesión monta el panel del restaurante. La `key` fuerza un remontaje al
 * cambiar de local, para que el estado local (y su namespace de localStorage)
 * se reinicialice limpio.
 */
export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [comprobando, setComprobando] = useState(true);

  /**
   * Preferencia de tema. Vive AQUÍ, fuera de Panel, a propósito: Panel se
   * remonta con key={session.restaurant.slug} si el usuario cambia de
   * restaurante, y el tema es una preferencia del navegador, no del local —
   * no debe reiniciarse en ese remontaje.
   *
   * El valor inicial ya lo decidió el script bloqueante de index.html (evita
   * el parpadeo); aquí solo se lee lo mismo para que React y el DOM
   * arranquen de acuerdo.
   */
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('cira:theme') === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('cira:theme', theme);
  }, [theme]);

  useEffect(() => {
    // Si el backend devuelve 401 en cualquier momento, volvemos al login.
    api.setUnauthorizedHandler(() => setSession(null));

    const token = api.getToken();
    if (!token) {
      setComprobando(false);
      return;
    }
    // Revalidar el token guardado para no montar el panel con una sesión muerta.
    api
      .fetchMe()
      .then((me) => setSession({ token, user: me.user, restaurant: me.restaurant }))
      .catch(() => {
        api.clearToken();
        setSession(null);
      })
      .finally(() => setComprobando(false));
  }, []);

  const handleLogout = () => {
    api.clearToken();
    setSession(null);
  };

  if (comprobando) {
    return (
      <div className="min-h-screen bg-brand-bg text-brand-muted flex items-center justify-center text-sm font-sans">
        Cargando…
      </div>
    );
  }

  if (!session) {
    return <LoginView onLogin={setSession} />;
  }

  return (
    <Panel
      key={session.restaurant.slug}
      session={session}
      onLogout={handleLogout}
      theme={theme}
      onThemeChange={setTheme}
    />
  );
}
