import React, { useState, useRef } from 'react';
import { Table, TableStatus, Reservation, Decoration, DecorationType } from '../types';
import { pasesDeMesa, horaDeSalida, pasesQueSePisan } from '../turnos';
import { TABLE_MODELS, modeloDeMesa, SiluetaSofa, SiluetaBarra } from './TableModels';
import { Plus, Trash2, RotateCw, Edit3, Check, Eye, HelpCircle, ZoomIn, Maximize2, Minus, Grid3x3, AlertTriangle, Timer, Hourglass } from 'lucide-react';
import { CiraSimbolo } from './CiraMarca';
import { motion } from 'motion/react';

export interface PlantModelInfo {
  id: string;
  name: string;
  description: string;
  render: (colorClass?: string) => React.ReactNode;
}

export const PLANT_MODELS: PlantModelInfo[] = [
  {
    id: 'rosette',
    name: 'Roseta de Hojas 💮',
    description: 'Follaje tupido con flores radiales',
    render: (colorClass = "text-[color:var(--planta-hoja)]") => (
      <svg className={`w-full h-full ${colorClass}`} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="2.5">
        <circle cx="50" cy="50" r="44" strokeDasharray="3 3" className="opacity-30" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => {
          const rad = (angle * Math.PI) / 180;
          const x = 50 + Math.cos(rad) * 20;
          const y = 50 + Math.sin(rad) * 20;
          return <circle key={angle} cx={x} cy={y} r="16" className="opacity-80" fill="currentColor" fillOpacity={0.22} strokeWidth="2" />;
        })}
        {[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((angle) => {
          const rad = (angle * Math.PI) / 180;
          const x = 50 + Math.cos(rad) * 12;
          const y = 50 + Math.sin(rad) * 12;
          return <circle key={angle} cx={x} cy={y} r="10" fill="currentColor" fillOpacity={0.33} strokeWidth="1.5" />;
        })}
        <circle cx="50" cy="50" r="6" fill="currentColor" fillOpacity={0.3} strokeWidth="2" />
        <circle cx="50" cy="50" r="1.5" fill="currentColor" fillOpacity={1} />
      </svg>
    )
  },
  {
    id: 'radial',
    name: 'Palmera Radial 🌴',
    description: 'Hojas spiky en forma de estrella',
    render: (colorClass = "text-[color:var(--planta-hoja)]") => (
      <svg className={`w-full h-full ${colorClass}`} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="50" cy="50" r="44" strokeDasharray="4 4" className="opacity-20" />
        {Array.from({ length: 12 }).map((_, i) => {
          const angle = (i * 360) / 12;
          const rad = (angle * Math.PI) / 180;
          const x1 = 50 + Math.cos(rad) * 6;
          const y1 = 50 + Math.sin(rad) * 6;
          const x2 = 50 + Math.cos(rad) * 44;
          const y2 = 50 + Math.sin(rad) * 44;
          return (
            <path
              key={i}
              d={`M ${x1} ${y1} Q ${50 + Math.cos(rad + 0.15) * 25} ${50 + Math.sin(rad + 0.15) * 25} ${x2} ${y2} Q ${50 + Math.cos(rad - 0.15) * 25} ${50 + Math.sin(rad - 0.15) * 25} ${x1} ${y1}`}
              fill="currentColor" fillOpacity={0.17}
              strokeWidth="1.8"
            />
          );
        })}
        <circle cx="50" cy="50" r="5" fill="currentColor" fillOpacity={0.55} />
      </svg>
    )
  },
  {
    id: 'flowery',
    name: 'Arbusto de Flores 🌸',
    description: 'Ramilletes de hojas con capullos',
    render: (colorClass = "text-[color:var(--planta-hoja)]") => (
      <svg className={`w-full h-full ${colorClass}`} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="50" cy="50" r="42" className="opacity-40" strokeWidth="1.5" />
        <circle cx="50" cy="50" r="32" className="opacity-20" strokeWidth="1" strokeDasharray="3 3" />
        {[0, 60, 120, 180, 240, 300].map((angle, i) => {
          const rad = (angle * Math.PI) / 180;
          const cx = 50 + Math.cos(rad) * 22;
          const cy = 50 + Math.sin(rad) * 22;
          return (
            <g key={i} transform={`translate(${cx}, ${cy})`}>
              {[0, 72, 144, 216, 288].map((pAngle) => {
                const prad = (pAngle * Math.PI) / 180;
                const px = Math.cos(prad) * 7;
                const py = Math.sin(prad) * 7;
                return <circle key={pAngle} cx={px} cy={py} r="4" fill="currentColor" fillOpacity={0.17} strokeWidth="1.2" />;
              })}
              <circle cx="0" cy="0" r="3.5" style={{ fill: 'var(--color-cira-dorado)' }} stroke="none" />
            </g>
          );
        })}
        <circle cx="50" cy="50" r="10" fill="currentColor" fillOpacity={0.28} />
        <path d="M 46 50 A 4 4 0 1 1 54 50" strokeWidth="2" />
      </svg>
    )
  },
  {
    id: 'concentric',
    name: 'Árbol Concéntrico 🌀',
    description: 'Anillos ondulados bosquejados',
    render: (colorClass = "text-[color:var(--planta-hoja)]") => (
      <svg className={`w-full h-full ${colorClass}`} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="2">
        <path
          d="M 50 4 C 77 3, 97 23, 96 50 C 95 77, 77 97, 50 96 C 23 95, 3 77, 4 50 C 5 23, 23 5, 50 4 Z"
          fill="currentColor" fillOpacity={0.06}
          strokeWidth="3"
        />
        <path
          d="M 50 16 C 70 15, 86 31, 85 50 C 84 69, 70 86, 50 85 C 30 84, 14 69, 15 50 C 16 30, 30 17, 50 16 Z"
          className="opacity-90" fill="currentColor" fillOpacity={0.11}
          strokeWidth="2"
          strokeDasharray="4 2"
        />
        <path
          d="M 50 28 C 63 27, 73 37, 72 50 C 71 63, 63 73, 50 72 C 37 71, 27 63, 28 50 C 29 37, 37 29, 50 28 Z"
          fill="currentColor" fillOpacity={0.22}
          strokeWidth="1.8"
        />
        <path
          d="M 50 40 C 56 39, 61 44, 60 50 C 59 56, 56 61, 50 60 C 44 59, 39 56, 40 50 C 41 44, 44 41, 50 40 Z"
          fill="currentColor" fillOpacity={0.1}
          strokeWidth="1.5"
        />
        <circle cx="50" cy="50" r="3" fill="currentColor" fillOpacity={1} />
        <path d="M 50 50 L 58 42 M 50 50 L 44 56 M 50 50 L 55 55" strokeWidth="1.2" />
      </svg>
    )
  },
  {
    id: 'fern',
    name: 'Helecho Estrella 🌿',
    description: 'Hojas radiales súper detalladas',
    render: (colorClass = "text-[color:var(--planta-hoja)]") => (
      <svg className={`w-full h-full ${colorClass}`} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="50" cy="50" r="44" strokeDasharray="1 3" className="opacity-25" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, i) => {
          return (
            <g key={i} transform={`translate(50, 50) rotate(${angle})`}>
              <line x1="0" y1="0" x2="43" y2="0" strokeWidth="2.5" />
              {[8, 16, 24, 32].map((dist) => {
                const size = 9 - dist * 0.15;
                return (
                  <g key={dist}>
                    <line x1={dist} y1="0" x2={dist + 3} y2={size} strokeWidth="1.8" />
                    <line x1={dist} y1="0" x2={dist + 3} y2={-size} strokeWidth="1.8" />
                  </g>
                );
              })}
            </g>
          );
        })}
        <circle cx="50" cy="50" r="6" fill="currentColor" fillOpacity={0.55} strokeWidth="2.5" />
      </svg>
    )
  },
  {
    id: 'starburst',
    name: 'Diente de León 🌾',
    description: 'Delineado geométrico de puntas finas',
    render: (colorClass = "text-[color:var(--planta-hoja)]") => (
      <svg className={`w-full h-full ${colorClass}`} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round">
        <circle cx="50" cy="50" r="44" strokeDasharray="5 5" className="opacity-10" />
        {Array.from({ length: 24 }).map((_, i) => {
          const angle = (i * 360) / 24;
          const rad = (angle * Math.PI) / 180;
          const len = i % 2 === 0 ? 43 : 30;
          const x2 = 50 + Math.cos(rad) * len;
          const y2 = 50 + Math.sin(rad) * len;
          return (
            <g key={i}>
              <line x1="50" y1="50" x2={x2} y2={y2} strokeWidth={i % 2 === 0 ? '1.5' : '0.8'} />
              {i % 2 === 0 && (
                <circle cx={x2} cy={y2} r="1.8" fill="currentColor" fillOpacity={1} stroke="none" />
              )}
            </g>
          );
        })}
        <circle cx="50" cy="50" r="7" fill="currentColor" fillOpacity={0.55} strokeWidth="1.8" />
        <circle cx="50" cy="50" r="2.5" fill="currentColor" fillOpacity={1} stroke="none" />
      </svg>
    )
  }
];

interface FloorPlanProps {
  tables: Table[];
  reservations: Reservation[];
  selectedTableId: string | null;
  onSelectTable: (id: string) => void;
  isEditMode: boolean;
  onUpdateTable: (table: Table) => void;
  onAddTable: (table: Table) => void;
  onDeleteTable: (id: string) => void;
  decorations: Decoration[];
  onUpdateDecoration: (dec: Decoration) => void;
  onAddDecoration: (dec: Decoration) => void;
  onDeleteDecoration: (id: string) => void;
  selectedDate?: string;
  currentTime?: Date;
  isToleranceEnabled?: boolean;
  /** Minutos que se estima que dura un servicio, para calcular los pases. */
  defaultSeatedDuration?: number;
  /** Abre la ficha de una reserva para cambiarle hora o mesa. */
  onEditReservation?: (reserva: Reservation) => void;
}

/** Halo del nombre de la mesa: se lee aunque se salga del tablero. */
const HALO = '0 0 2px var(--mesa-halo), 0 0 2px var(--mesa-halo), 0 0 4px var(--mesa-halo)';

export const FloorPlan: React.FC<FloorPlanProps> = ({
  tables,
  reservations,
  selectedTableId,
  onSelectTable,
  isEditMode,
  onUpdateTable,
  onAddTable,
  onDeleteTable,
  decorations = [],
  onUpdateDecoration,
  onAddDecoration,
  onDeleteDecoration,
  selectedDate = new Date().toISOString().split('T')[0],
  currentTime = new Date(),
  isToleranceEnabled = true,
  defaultSeatedDuration = 120,
  onEditReservation,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Zoom del plano: en pantallas estrechas (móvil) el lienzo mantiene sus
  // proporciones (ancho/alto mínimos) y se puede desplazar y ampliar para que
  // las mesas no se solapen. En escritorio, a zoom 1 ocupa el 100% como antes.
  const ZOOM_MIN = 0.7;
  const ZOOM_MAX = 2;
  const BASE_W = 600; // ancho de referencia del plano (px) a zoom 1
  const BASE_H = 460; // alto de referencia del plano (px) a zoom 1
  const [zoom, setZoom] = useState<number>(1);
  const zoomIn = () => setZoom((z) => Math.min(ZOOM_MAX, +(z + 0.2).toFixed(2)));
  const zoomOut = () => setZoom((z) => Math.max(ZOOM_MIN, +(z - 0.2).toFixed(2)));
  const zoomReset = () => setZoom(1);

  // Medio punto porcentual: unos 3 px en el lienzo. Suficientemente fino para
  // colocar a gusto y suficientemente basto para que dos mesas seguidas queden
  // alineadas sin pelearse con el ratón.
  const PASO_REJILLA = 0.5;
  const [snapActivo, setSnapActivo] = useState<boolean>(() => {
    // Clave con prefijo `cira:` porque el panel comparte origen con la web del
    // dueño; se lee la vieja una vez para no perder la preferencia.
    const guardado = localStorage.getItem('cira:plano_rejilla') ?? localStorage.getItem('plano_rejilla');
    return guardado === null ? true : guardado === '1';
  });
  const alternarSnap = () => {
    setSnapActivo((v) => {
      localStorage.setItem('cira:plano_rejilla', v ? '0' : '1');
      return !v;
    });
  };

  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [activeDragType, setActiveDragType] = useState<'table' | 'decoration' | null>(null);
  const [editingPropertiesId, setEditingPropertiesId] = useState<string | null>(null);
  const [editingDecorationId, setEditingDecorationId] = useState<string | null>(null);
  const [editToolType, setEditToolType] = useState<'table' | 'decoration'>('table');

  // Quick state for creating a new table
  const [newTableName, setNewTableName] = useState<string>('');
  const [newTableSeats, setNewTableSeats] = useState<number>(4);
  const [newTableModel, setNewTableModel] = useState<string>('cuadrada');

  // Quick state for creating a new decoration
  const [newDecName, setNewDecName] = useState<string>('');
  const [newDecType, setNewDecType] = useState<DecorationType>('plant');
  const [newDecWidth, setNewDecWidth] = useState<number>(40);
  const [newDecHeight, setNewDecHeight] = useState<number>(40);

  /**
   * Todos los pases de una mesa en la fecha que se mira, en orden de hora.
   *
   * Una mesa no se ocupa una vez por servicio: entra un grupo a las ocho y otro
   * a las diez y media. Enseñar solo el primero deja al camarero creyendo que
   * la mesa queda libre el resto de la noche.
   *
   * Las reservas ya vienen filtradas por turno desde arriba.
   */
  const pasesDeLaMesa = (tableId: string): Reservation[] =>
    pasesDeMesa(reservations, tableId, selectedDate, 'dia');

  // El pase que toca ahora: el primero que aún no ha terminado.
  const getActiveReservationForTable = (tableId: string): Reservation | undefined => {
    return pasesDeLaMesa(tableId)[0];
  };

  /**
   * Estado real de una mesa EN LA FECHA QUE SE ESTÁ MIRANDO.
   *
   * `table.status` viene de un único campo guardado, sin fecha: sirve para el
   * servicio de hoy (alguien sienta a un cliente de paso) pero no significa
   * nada para mañana. Sin esta distinción, una mesa marcada como ocupada se
   * quedaba roja para siempre y en todos los días del calendario.
   *
   * "Fuera de servicio" sí es global: una mesa rota lo está todos los días.
   */
  const estadoEnLaFecha = (table: Table): TableStatus => {
    if (table.status === 'out_of_service') return 'out_of_service';
    const pase = getActiveReservationForTable(table.id);
    // Un grupo ya sentado OCUPA la mesa: pintarla como reservada escondía
    // justo lo que el camarero necesita saber.
    if (pase) return pase.status === 'seated' ? 'occupied' : 'reserved';

    const hoy = new Date().toISOString().split('T')[0];
    // Solo el día de hoy puede estar "ocupada" de verdad: es un estado del
    // servicio en curso, no un dato del calendario.
    if (selectedDate === hoy) return table.status;
    return 'free';
  };

  // Drag and Drop implementation relative to canvas percentage
  const handlePointerDown = (e: React.PointerEvent, id: string, type: 'table' | 'decoration') => {
    if (!isEditMode) return;
    e.preventDefault();
    setActiveDragId(id);
    setActiveDragType(type);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  /**
   * Ajusta una posición a la rejilla, si está puesta.
   *
   * Antes se redondeaba siempre al 1%, y eso son saltos de unos seis píxeles:
   * con la rejilla quitada no había forma de afinar. Ahora el imán se puede
   * apagar, y cuando está puesto se guarda con dos decimales porque en Supabase
   * la posición es `numeric` y los aguanta.
   */
  const ajustar = (valor: number) => {
    const v = snapActivo ? Math.round(valor / PASO_REJILLA) * PASO_REJILLA : valor;
    return Math.round(v * 100) / 100;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isEditMode || !activeDragId || !containerRef.current || !activeDragType) return;

    const rect = containerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;

    // Bound positions between 1% and 95% to avoid overflowing borders
    const boundedX = Math.max(1, Math.min(95, ajustar(x)));
    const boundedY = Math.max(1, Math.min(95, ajustar(y)));
    
    if (activeDragType === 'table') {
      const tableToUpdate = tables.find(t => t.id === activeDragId);
      if (tableToUpdate) {
        onUpdateTable({
          ...tableToUpdate,
          x: boundedX,
          y: boundedY
        });
      }
    } else if (activeDragType === 'decoration') {
      const decToUpdate = decorations.find(d => d.id === activeDragId);
      if (decToUpdate) {
        onUpdateDecoration({
          ...decToUpdate,
          x: boundedX,
          y: boundedY
        });
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (activeDragId) {
      setActiveDragId(null);
      setActiveDragType(null);
    }
  };

  // Rotate a table
  const handleRotate = (table: Table) => {
    onUpdateTable({
      ...table,
      rotation: (table.rotation + 90) % 360
    });
  };

  // Rotate a decoration
  const handleRotateDecoration = (dec: Decoration) => {
    onUpdateDecoration({
      ...dec,
      rotation: (dec.rotation + 45) % 360
    });
  };

  // Fast change seats
  const handleSeatsChange = (table: Table, increment: boolean) => {
    const nextSeats = increment ? table.seats + 2 : Math.max(1, table.seats - 1);
    onUpdateTable({
      ...table,
      seats: nextSeats
    });
  };

  // Add customized table
  const handleCreateNewTable = () => {
    const id = 'table-' + Date.now();
    const name = newTableName.trim() || `Mesa ${tables.length + 1}`;
    
    const newTable: Table = {
      id,
      name,
      seats: newTableSeats,
      status: 'free',
      x: 45, // Spawn at the center
      y: 45,
      // `shape` se mantiene por lo que ya había guardado; lo que manda para
      // dibujar es `model`.
      shape: 'square',
      model: newTableModel,
      rotation: 0
    };

    onAddTable(newTable);
    setNewTableName('');
    setEditingPropertiesId(null);
  };

  // Add customized decoration
  const handleCreateNewDecoration = () => {
    const id = 'dec-' + Date.now();
    const defaultLabels: Record<DecorationType, string> = {
      wall: 'Pared/Muro',
      furniture: 'Mueble/Sillón',
      plant: 'Planta',
      bar_counter: 'Barra Cocina'
    };
    const name = newDecName.trim() || `${defaultLabels[newDecType]} ${decorations.length + 1}`;

    // Setup typical default widths/heights based on the type
    let width = 40;
    let height = 40;
    if (newDecType === 'wall') {
      width = 100;
      height = 12;
    } else if (newDecType === 'bar_counter') {
      width = 60;
      height = 150;
    }

    const newDec: Decoration = {
      id,
      name,
      type: newDecType,
      x: 45,
      y: 45,
      width,
      height,
      rotation: 0,
      plantModel: newDecType === 'plant' ? 'rosette' : undefined
    };

    onAddDecoration(newDec);
    setNewDecName('');
    setEditingDecorationId(null);
  };

  /**
   * Color de la mesa según su estado.
   *
   * Devuelve una clase `.mesa-*` (index.css) que fija las variables con las
   * que se pinta el tablero. Las sillas no cambian: el estado se lee en la
   * mesa. Y cada estado se distingue también sin color (relleno, rayado,
   * contorno y etiqueta), para quien no distingue bien los colores.
   */
  const getStatusColor = (table: Table) => {
    switch (estadoEnLaFecha(table)) {
      case 'occupied':
        return 'mesa-ocupada';
      case 'reserved':
        return 'mesa-reservada';
      case 'out_of_service':
        return 'mesa-fuera';
      default: // free
        return 'mesa-libre';
    }
  };

  return (
    <div className="flex flex-col h-full bg-brand-surface border border-brand-outline rounded-2xl overflow-hidden shadow-xl">
      {/* Map Control Bar */}
      <div className="flex flex-wrap items-center justify-between p-4 bg-brand-surface-low border-b border-brand-outline gap-4">
        <div>
          <h3 className="font-display text-2xl leading-none text-brand-text flex items-center gap-2">
            Plano del restaurante
            {isEditMode && <span className="bg-brand-primary/10 border border-brand-primary/40 text-brand-primary px-2 py-0.5 rounded-full text-[11px] font-sans font-semibold tracking-wide">Edición</span>}
          </h3>
          <p className="text-xs text-brand-muted">
            {isEditMode 
              ? 'Mantén presionado y arrastra para reubicar. Haz clic en una mesa para cambiar su tamaño, forma o eliminarla.' 
              : 'Selecciona una mesa para gestionar su reserva o cambiar su estado.'}
          </p>
        </div>

        {/* Edit mode quick panel */}
        {isEditMode && (
          <div className="flex flex-wrap items-center gap-3 bg-brand-surface-high border border-brand-outline p-2 rounded-xl text-xs">
            {/* Tool Toggler */}
            <div className="flex bg-brand-surface-low p-0.5 rounded border border-brand-outline">
              <button
                onClick={() => setEditToolType('table')}
                className={`px-2 py-1 rounded text-[10px] font-bold transition-all cursor-pointer ${
                  editToolType === 'table'
                    ? 'bg-brand-primary text-brand-surface'
                    : 'text-brand-muted hover:text-brand-text'
                }`}
              >
                Mesas
              </button>
              <button
                onClick={() => setEditToolType('decoration')}
                className={`px-2 py-1 rounded text-[10px] font-bold transition-all cursor-pointer ${
                  editToolType === 'decoration'
                    ? 'bg-brand-primary text-brand-surface'
                    : 'text-brand-muted hover:text-brand-text'
                }`}
              >
                Decoraciones
              </button>
            </div>

            {editToolType === 'table' ? (
              <>
                <input
                  type="text"
                  placeholder="Nombre (ej. Mesa 9)"
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  className="bg-brand-surface-low border border-brand-outline rounded px-2 py-1 text-xs text-brand-text w-28 focus:outline-none focus:border-brand-primary font-sans"
                />
                <select
                  value={newTableModel}
                  onChange={(e) => setNewTableModel(e.target.value)}
                  className="bg-brand-surface-low border border-brand-outline rounded px-1.5 py-1 text-xs text-brand-text cursor-pointer"
                >
                  {TABLE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1">
                  <span className="text-brand-muted text-[10px]">Asientos:</span>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={newTableSeats}
                    onChange={(e) => setNewTableSeats(Number(e.target.value))}
                    className="bg-brand-surface-low border border-brand-outline rounded w-10 text-center py-0.5 text-xs text-brand-text font-sans"
                  />
                </div>
                <button
                  onClick={handleCreateNewTable}
                  className="flex items-center gap-1 bg-brand-primary text-brand-surface px-2.5 py-1 rounded font-bold font-sans text-xs transition-colors hover:bg-brand-primary/90 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Añadir Mesa
                </button>
              </>
            ) : (
              <>
                <input
                  type="text"
                  placeholder="Nombre (ej. Muro 1)"
                  value={newDecName}
                  onChange={(e) => setNewDecName(e.target.value)}
                  className="bg-brand-surface-low border border-brand-outline rounded px-2 py-1 text-xs text-brand-text w-36 focus:outline-none focus:border-brand-primary font-sans"
                />
                <select
                  value={newDecType}
                  onChange={(e) => setNewDecType(e.target.value as DecorationType)}
                  className="bg-brand-surface-low border border-brand-outline rounded px-1.5 py-1 text-xs text-brand-text cursor-pointer capitalize"
                >
                  <option value="plant">Planta 🌿</option>
                  <option value="wall">Pared / Muro 🧱</option>
                  <option value="furniture">Mueble / Sofá 🛋️</option>
                  <option value="bar_counter">Barra Cocina 🎛️</option>
                </select>
                <button
                  onClick={handleCreateNewDecoration}
                  className="flex items-center gap-1 bg-brand-primary text-brand-surface px-2.5 py-1 rounded font-bold font-sans text-xs transition-colors hover:bg-brand-primary/90 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Añadir Decoración
                </button>
              </>
            )}

            {/* Imán de la rejilla. Puesto, alinea mesas en fila sin pelearse
                con el ratón; quitado, deja colocar al píxel. */}
            <button
              onClick={alternarSnap}
              title={
                snapActivo
                  ? 'Rejilla activa: las piezas se alinean solas. Púlsalo para moverlas libremente.'
                  : 'Movimiento libre. Púlsalo para que las piezas se alineen a la rejilla.'
              }
              className={`ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-sans transition-colors cursor-pointer ${
                snapActivo
                  ? 'bg-brand-primary/15 border-brand-primary/40 text-brand-primary'
                  : 'bg-brand-surface-low border-brand-outline text-brand-muted hover:text-brand-text'
              }`}
            >
              <Grid3x3 className="w-3.5 h-3.5" />
              {snapActivo ? 'Rejilla' : 'Libre'}
            </button>
          </div>
        )}
      </div>

      {/* Main Floor Grid Area */}
      <div className="flex-1 relative overflow-hidden flex flex-col md:flex-row h-full min-h-[450px]">

        {/* Canvas area: scrolleable, con el escenario dimensionado por zoom dentro */}
        <div className="flex-1 relative overflow-hidden">
          <div className="absolute inset-0 overflow-auto">
            <div
              ref={containerRef}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              style={{
                width: `max(100%, ${Math.round(BASE_W * zoom)}px)`,
                height: `max(100%, ${Math.round(BASE_H * zoom)}px)`,
              }}
              className="relative grid-canvas bg-brand-surface-lowest p-6 select-none"
              id="floor-plan-canvas"
            >
          {/* Rayado de las mesas fuera de servicio (lo usa .mesa-fuera). */}
          <svg width="0" height="0" className="absolute" aria-hidden="true">
            <defs>
              <pattern id="mesa-rayado" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" style={{ fill: 'var(--color-brand-surface)' }} />
                <line x1="3" y1="0" x2="3" y2="6" style={{ stroke: 'var(--color-brand-muted)' }} strokeWidth="1.8" strokeOpacity="0.6" />
              </pattern>
            </defs>
          </svg>
          {/* Section labels */}
          <div className="absolute top-4 left-6 pointer-events-none font-display text-[15px] tracking-[0.2em] uppercase" style={{ color: 'var(--etiqueta-zona)' }}>
            SALA PRINCIPAL
          </div>
          <div className="absolute bottom-6 left-6 pointer-events-none font-display text-[15px] tracking-[0.2em] uppercase" style={{ color: 'var(--etiqueta-zona)' }}>
            TERRAZA EXTERIOR
          </div>
          <div className="absolute bottom-6 right-20 pointer-events-none font-display text-[15px] tracking-[0.2em] uppercase" style={{ color: 'var(--etiqueta-zona)' }}>
            BARRA
          </div>

          {/* Render Tables */}
          {tables.map((table) => {
            const activeRes = getActiveReservationForTable(table.id);
            const isSelected = selectedTableId === table.id;
            const isEditingProperties = editingPropertiesId === table.id;
            const modelo = modeloDeMesa(table.model, table.shape);

            return (
              <div
                key={table.id}
                style={{
                  position: 'absolute',
                  left: `${table.x}%`,
                  top: `${table.y}%`,
                  transform: `rotate(${table.rotation}deg)`,
                  touchAction: 'none',
                  // El tamaño lo manda el mueble: una mesa corrida ocupa lo que
                  // ocupa, y no puede caber en el mismo cuadrado que una de dos.
                  width: modelo.size.w,
                  height: modelo.size.h,
                }}
                onPointerDown={(e) => handlePointerDown(e, table.id, 'table')}
                onClick={() => {
                  if (isEditMode) {
                    setEditingPropertiesId(isEditingProperties ? null : table.id);
                    setEditingDecorationId(null);
                  } else {
                    onSelectTable(table.id);
                  }
                }}
                className={`flex flex-col items-center justify-center cursor-pointer transition-all duration-150 relative text-brand-text-dim ${getStatusColor(table)} ${
                  isSelected ? 'scale-105 z-10' : 'hover:z-10'
                } ${isEditMode ? 'hover:scale-105 active:scale-95' : ''}`}
                id={`dom-table-${table.id}`}
              >
                {/* Selección: un anillo discontinuo alrededor del mueble. No se
                    cambia el color de la mesa, que es el que cuenta su estado. */}
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute -inset-2 rounded-2xl border-2 border-dashed border-brand-text/70 bg-brand-text/5 pointer-events-none"
                  />
                )}

                {/* El mueble. Va detrás del texto y no recibe clics: de eso se
                    encarga el contenedor, que es quien conoce el modo edición. */}
                <svg
                  viewBox={modelo.viewBox}
                  preserveAspectRatio="xMidYMid meet"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-hidden="true"
                >
                  {modelo.render(table.seats)}
                </svg>

                {/* Nombre de la mesa, derecho aunque el mueble gire. Va sobre el
                    tablero, sin caja detrás: el tablero ya es su fondo. */}
                <div
                  style={{ transform: `rotate(-${table.rotation}deg)`, textShadow: HALO }}
                  className="relative z-10 flex flex-col items-center justify-center text-center pointer-events-none"
                >
                  <span
                    className="font-display text-[13px] leading-none tracking-wide whitespace-nowrap"
                    style={{ color: 'var(--mesa-texto)' }}
                  >
                    {table.name}
                  </span>

                  {modelo.maxSillas > 1 && (
                    <span
                      className="font-mono text-[9px] font-semibold leading-none mt-0.5"
                      style={{ color: 'var(--mesa-texto-tenue)' }}
                    >
                      {table.seats} pax
                    </span>
                  )}
                </div>

                {/* Avisos de la mesa (cliente, cronómetros, estado), DEBAJO del
                    mueble y siempre derechos: encima tapaban el nombre. Se
                    traslada en el marco girado y luego se deshace el giro
                    alrededor del centro de la mesa. */}
                <div
                  style={{
                    transformOrigin: '0 0',
                    transform: `rotate(-${table.rotation}deg) translate(-50%, ${
                      (table.rotation % 180 === 0 ? modelo.size.h : modelo.size.w) / 2 - 4
                    }px)`,
                  }}
                  className="absolute left-1/2 top-1/2 z-20 flex flex-col items-center gap-0.5 pointer-events-none"
                >
                  {/* Active Booking Badge */}
                  {activeRes && (
                    <div className={`${activeRes.status === 'seated' ? 'bg-brand-primary' : 'bg-brand-tertiary'} text-brand-surface font-sans font-semibold text-[9px] leading-[14px] px-1.5 rounded-full tracking-wide shadow-sm shrink-0 whitespace-nowrap`}>
                      {activeRes.customerName.split(' ')[0]}
                    </div>
                  )}

                  {/* Countdown Timer for Seated Reservations */}
                  {activeRes && activeRes.status === 'seated' && activeRes.seatedAt && (
                    (() => {
                      const seatedTime = new Date(activeRes.seatedAt).getTime();
                      const limitMs = (activeRes.customDurationMinutes || 120) * 60 * 1000;
                      const elapsedMs = currentTime.getTime() - seatedTime;
                      const remainingMs = limitMs - elapsedMs;

                      if (remainingMs > 0) {
                        const totalSecs = Math.floor(remainingMs / 1000);
                        const h = Math.floor(totalSecs / 3600);
                        const m = Math.floor((totalSecs % 3600) / 60);
                        const s = totalSecs % 60;
                        const formatted = `${h > 0 ? h + ':' : ''}${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
                        
                        return (
                          <div className={`font-mono text-[9px] font-bold px-1.5 leading-[14px] rounded-full flex items-center gap-1 shadow-sm shrink-0 bg-brand-surface border ${
                            remainingMs < 15 * 60 * 1000
                              ? 'text-brand-danger border-brand-danger'
                              : 'text-brand-success border-brand-success/60'
                          }`}>
                            <Timer className="w-2.5 h-2.5" aria-hidden="true" />
                            {formatted}
                          </div>
                        );
                      } else {
                        return (
                          <div role="alert" className="bg-brand-danger text-brand-surface font-sans font-semibold text-[9px] leading-[14px] px-1.5 rounded-full flex items-center gap-1 shrink-0 whitespace-nowrap">
                            <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" /> Tiempo cumplido
                          </div>
                        );
                      }
                    })()
                  )}

                  {/* Late Tolerance Countdown Timer for Confirmed Reservations */}
                  {isToleranceEnabled && activeRes && activeRes.status === 'confirmed' && (
                    (() => {
                      const today = new Date().toISOString().split('T')[0];
                      if (activeRes.date !== today) return null;

                      const [hours, minutes] = activeRes.time.split(':').map(Number);
                      const resDateTime = new Date();
                      resDateTime.setHours(hours, minutes, 0, 0);

                      const diffMs = currentTime.getTime() - resDateTime.getTime();

                      if (diffMs >= 0) {
                        const toleranceLimitMs = 15 * 60 * 1000;
                        const remainingToleranceMs = toleranceLimitMs - diffMs;

                        if (remainingToleranceMs > 0) {
                          const totalSecs = Math.floor(remainingToleranceMs / 1000);
                          const m = Math.floor(totalSecs / 60);
                          const s = totalSecs % 60;
                          const formatted = `${m}:${s.toString().padStart(2, '0')}`;

                          return (
                            <div className="bg-brand-surface text-brand-tertiary border border-brand-tertiary font-mono font-bold text-[9px] leading-[14px] px-1.5 rounded-full flex items-center gap-1 shrink-0 whitespace-nowrap" title="Tolerancia de llegada">
                              <Hourglass className="w-2.5 h-2.5" aria-hidden="true" />
                              {formatted}
                            </div>
                          );
                        } else {
                          return (
                            <div role="alert" className="bg-brand-danger text-brand-surface font-sans font-semibold text-[9px] leading-[14px] px-1.5 rounded-full flex items-center gap-1 shrink-0 whitespace-nowrap">
                              <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" /> Liberando
                            </div>
                          );
                        }
                      }
                      return null;
                    })()
                  )}
                  
                  {/* Occupied sign */}
                  {!activeRes && estadoEnLaFecha(table) === 'occupied' && (
                    <div className="bg-brand-surface text-brand-primary border border-brand-primary/60 font-sans font-semibold text-[9px] leading-[14px] px-1.5 rounded-full shadow-sm shrink-0">
                      Ocupada
                    </div>
                  )}

                  {estadoEnLaFecha(table) === 'out_of_service' && (
                    <div className="bg-brand-surface text-brand-muted border border-brand-outline font-sans font-semibold text-[9px] leading-[14px] px-1.5 rounded-full shrink-0 whitespace-nowrap">
                      Fuera de servicio
                    </div>
                  )}
                </div>

                {/* Pases siguientes: la mesa vuelve a estar reservada más tarde.
                    Sin esto, el camarero cree que queda libre el resto del
                    servicio y la ofrece a quien entra por la puerta. */}
                {!isEditMode && (() => {
                  const pases = pasesDeLaMesa(table.id);
                  if (pases.length < 2) return null;

                  const siguientes = pases.slice(1);
                  const choques = pasesQueSePisan(pases, defaultSeatedDuration);
                  const seSolapan = choques.length > 0;

                  // Al pulsar se abre la reserva que hay que mover: en un choque
                  // es la que llega tarde, y si no, simplemente la siguiente. Es
                  // el atajo para cambiarle la hora o pasarla a otra mesa sin
                  // tener que ir a buscarla a la agenda.
                  const aEditar = seSolapan ? choques[0].despues : siguientes[0];

                  const detalle =
                    (seSolapan
                      ? '¡Se pisan! La siguiente entra antes de que la anterior termine.\n\n'
                      : `${pases.length} pases en esta mesa.\n\n`) +
                    pases
                      .map(
                        (p) =>
                          `${p.time}–${horaDeSalida(p, defaultSeatedDuration)}  ${p.customerName} (${p.pax}p)`
                      )
                      .join('\n') +
                    (onEditReservation ? `\n\nPulsa para editar la de ${aEditar.customerName}.` : '');

                  return (
                    <button
                      type="button"
                      style={{ transform: `rotate(-${table.rotation}deg)` }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        // Sin esto, el clic también seleccionaría la mesa por debajo.
                        e.stopPropagation();
                        onEditReservation?.(aEditar);
                      }}
                      className={`absolute -bottom-1.5 -right-1.5 rounded-full min-w-[16px] h-[16px] px-1 flex items-center justify-center z-20 shadow-md font-mono font-bold text-[9px] border transition-transform ${
                        onEditReservation ? 'cursor-pointer hover:scale-125' : 'cursor-default'
                      } ${
                        seSolapan
                          ? 'bg-brand-danger text-brand-surface border-brand-surface'
                          : 'bg-brand-tertiary text-brand-surface border-brand-surface'
                      }`}
                      title={detalle}
                      aria-label={seSolapan ? 'Reservas que se pisan' : `${siguientes.length} pases más`}
                    >
                      {seSolapan ? <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" /> : `+${siguientes.length}`}
                    </button>
                  );
                })()}

                {/* Table selection helper */}
                {isSelected && !isEditMode && (
                  <span className="absolute -top-1.5 -right-1.5 bg-brand-text text-brand-surface rounded-full p-0.5 shadow-md flex items-center justify-center z-10">
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                )}
              </div>
            );
          })}

          {/* Render Decorations */}
          {decorations.map((dec) => {
            const isSelected = editingDecorationId === dec.id;

            return (
              <div
                key={dec.id}
                style={{
                  position: 'absolute',
                  left: `${dec.x}%`,
                  top: `${dec.y}%`,
                  width: `${dec.width}px`,
                  height: `${dec.height}px`,
                  transform: `rotate(${dec.rotation}deg)`,
                  touchAction: 'none',
                }}
                onPointerDown={(e) => handlePointerDown(e, dec.id, 'decoration')}
                onClick={() => {
                  if (isEditMode) {
                    setEditingDecorationId(isSelected ? null : dec.id);
                    setEditingPropertiesId(null); // Deselect table
                  }
                }}
                /* Sin caja ni etiqueta: en un plano, el mueble se reconoce por
                   su silueta, igual que las mesas. El nombre sigue estando en
                   el `title`, que es donde no estorba. El muro sí es un bloque
                   macizo, porque eso es exactamente lo que representa. */
                className={`flex items-center justify-center cursor-pointer transition-all duration-150 relative select-none
                  ${dec.type === 'wall' ? 'muro-plano' : ''}
                  ${isSelected && isEditMode ? 'ring-2 ring-brand-primary rounded-lg scale-105 z-20' : ''}
                  ${isEditMode ? 'hover:scale-105' : ''}
                `}
                title={dec.name}
              >
                {/* La silueta gira CON el mueble. Antes se contrarrotaba para
                    mantener el nombre derecho; sin nombre, contrarrotar solo
                    conseguía que un sofá apaisado saliera de canto. */}
                <div className="w-full h-full flex items-center justify-center pointer-events-none">
                  {dec.type === 'plant' && (() => {
                    const model = PLANT_MODELS.find(m => m.id === dec.plantModel) || PLANT_MODELS[0];
                    return (
                      // Vista cenital de una maceta: el aro de barro y la planta dentro.
                      <div
                        className="w-full h-full rounded-full flex items-center justify-center p-[8%] border-2"
                        style={{ background: 'var(--planta-fondo)', borderColor: 'var(--planta-maceta)' }}
                      >
                        {model.render('text-[color:var(--planta-hoja)]')}
                      </div>
                    );
                  })()}
                  {dec.type === 'furniture' && (
                    <span className="w-full h-full">
                      <SiluetaSofa />
                    </span>
                  )}
                  {dec.type === 'bar_counter' && (
                    <span className="w-full h-full">
                      <SiluetaBarra />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
            </div>
          </div>

          {/* Controles de Zoom (flotan sobre el lienzo) */}
          <div className="absolute bottom-3 right-3 z-30 flex flex-col items-center bg-brand-surface/90 backdrop-blur border border-brand-outline rounded-xl shadow-lg overflow-hidden">
            <button
              onClick={zoomIn}
              disabled={zoom >= ZOOM_MAX}
              title="Acercar"
              className="p-2 text-brand-text hover:bg-brand-surface-high disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <div className="w-full px-2 py-1 text-center text-[9px] font-mono text-brand-muted border-y border-brand-outline/60 tabular-nums">
              {Math.round(zoom * 100)}%
            </div>
            <button
              onClick={zoomOut}
              disabled={zoom <= ZOOM_MIN}
              title="Alejar"
              className="p-2 text-brand-text hover:bg-brand-surface-high disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              onClick={zoomReset}
              title="Ajustar / restablecer"
              className="p-2 text-brand-primary hover:bg-brand-surface-high border-t border-brand-outline/60 transition-colors cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sidebar property editor in Edit Mode */}
        {isEditMode && editingPropertiesId && (
          <div className="w-full md:w-64 bg-brand-surface-high border-t md:border-t-0 md:border-l border-brand-outline p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-brand-outline pb-2 mb-4">
                <h4 className="font-sans font-bold text-xs text-brand-text uppercase tracking-wider">
                  Mesa Seleccionada
                </h4>
                <button
                  onClick={() => setEditingPropertiesId(null)}
                  className="text-brand-muted hover:text-brand-secondary text-xs cursor-pointer"
                >
                  Cerrar
                </button>
              </div>

              {(() => {
                const table = tables.find(t => t.id === editingPropertiesId);
                if (!table) return <p className="text-xs text-brand-muted">Mesa no encontrada</p>;

                return (
                  <div className="space-y-4">
                    {/* Rename */}
                    <div>
                      <label className="text-[10px] uppercase font-mono text-brand-muted block mb-1">Nombre Identificador</label>
                      <input
                        type="text"
                        value={table.name}
                        onChange={(e) => onUpdateTable({ ...table, name: e.target.value })}
                        className="w-full bg-brand-surface-low border border-brand-outline rounded px-2.5 py-1.5 text-xs text-brand-text font-sans focus:outline-none focus:border-brand-primary"
                      />
                    </div>

                    {/* Catálogo de muebles. Sustituye al antiguo botón de
                        "geometría": el mueble ya dice la forma, y además
                        distingue un reservado de una mesa alta, que antes se
                        dibujaban igual. */}
                    <div>
                      <span className="text-[10px] uppercase font-mono text-brand-muted block mb-2 font-bold">
                        Tipo de Mesa (Vista Cenital)
                      </span>
                      <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                        {TABLE_MODELS.map((modelo) => {
                          const elegido = modeloDeMesa(table.model, table.shape).id === modelo.id;
                          return (
                            <button
                              key={modelo.id}
                              type="button"
                              onClick={() => onUpdateTable({ ...table, model: modelo.id })}
                              className={`flex flex-col items-center justify-between p-2 rounded-xl border transition-all text-center cursor-pointer bg-brand-surface-low/50 hover:bg-brand-surface-low ${
                                elegido
                                  ? 'border-brand-primary ring-1 ring-brand-primary/50 bg-brand-primary/5'
                                  : 'border-brand-outline hover:border-brand-primary/40'
                              }`}
                              title={modelo.description}
                            >
                              <div
                                className={`w-full h-12 flex items-center justify-center mb-1 ${
                                  elegido ? 'text-brand-primary' : 'text-brand-text-dim'
                                }`}
                              >
                                <svg
                                  viewBox={modelo.viewBox}
                                  preserveAspectRatio="xMidYMid meet"
                                  className="w-full h-full"
                                >
                                  {/* Con la capacidad real, para ver de una vez
                                      cómo va a quedar esta mesa concreta. */}
                                  {modelo.render(table.seats)}
                                </svg>
                              </div>
                              <div className="text-[9px] font-sans font-bold text-brand-text leading-tight">
                                {modelo.name}
                              </div>
                              <div className="text-[7px] text-brand-muted font-sans line-clamp-1 w-full leading-tight mt-0.5">
                                {modelo.description}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Capacity Seats */}
                    <div>
                      <span className="text-[10px] uppercase font-mono text-brand-muted block mb-1.5">Capacidad Máxima (Comensales)</span>
                      <div className="flex items-center justify-between bg-brand-surface-low border border-brand-outline rounded p-1">
                        <button
                          onClick={() => handleSeatsChange(table, false)}
                          className="px-2 py-1 text-xs font-bold text-brand-secondary hover:bg-brand-surface-high rounded cursor-pointer"
                        >
                          -
                        </button>
                        <span className="text-xs font-mono font-bold text-brand-text">{table.seats} pax</span>
                        <button
                          onClick={() => handleSeatsChange(table, true)}
                          className="px-2 py-1 text-xs font-bold text-brand-primary hover:bg-brand-surface-high rounded cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Rotate */}
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleRotate(table)}
                        className="flex-1 flex items-center justify-center gap-1.5 bg-brand-surface-low border border-brand-outline hover:bg-brand-surface-highest text-brand-text py-2 rounded text-xs transition-colors cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5 text-brand-primary" />
                        Rotar 90°
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Danger Zone: Delete */}
            <div className="pt-4 border-t border-brand-outline mt-6">
              <button
                onClick={() => {
                  if (confirm('¿Estás seguro de que quieres eliminar esta mesa del plano?')) {
                    onDeleteTable(editingPropertiesId);
                    setEditingPropertiesId(null);
                  }
                }}
                className="w-full flex items-center justify-center gap-1.5 bg-brand-secondary/10 border border-brand-secondary/20 hover:bg-brand-secondary/25 text-brand-secondary py-2 rounded text-xs transition-colors font-sans cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar Mesa
              </button>
            </div>
          </div>
        )}

        {/* Sidebar decoration property editor in Edit Mode */}
        {isEditMode && editingDecorationId && (
          <div className="w-full md:w-64 bg-brand-surface-high border-t md:border-t-0 md:border-l border-brand-outline p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-brand-outline pb-2 mb-4">
                <h4 className="font-sans font-bold text-xs text-brand-text uppercase tracking-wider">
                  Decoración
                </h4>
                <button
                  onClick={() => setEditingDecorationId(null)}
                  className="text-brand-muted hover:text-brand-secondary text-xs cursor-pointer"
                >
                  Cerrar
                </button>
              </div>

              {(() => {
                const dec = decorations.find(d => d.id === editingDecorationId);
                if (!dec) return <p className="text-xs text-brand-muted">Decoración no encontrada</p>;

                return (
                  <div className="space-y-4">
                    {/* Rename */}
                    <div>
                      <label className="text-[10px] uppercase font-mono text-brand-muted block mb-1">Nombre</label>
                      <input
                        type="text"
                        value={dec.name}
                        onChange={(e) => onUpdateDecoration({ ...dec, name: e.target.value })}
                        className="w-full bg-brand-surface-low border border-brand-outline rounded px-2.5 py-1.5 text-xs text-brand-text font-sans focus:outline-none focus:border-brand-primary"
                      />
                    </div>

                    {/* Width adjustment */}
                    <div>
                      <span className="text-[10px] uppercase font-mono text-brand-muted block mb-1.5">Ancho (px): {dec.width}</span>
                      <input
                        type="range"
                        min="10"
                        max="400"
                        value={dec.width}
                        onChange={(e) => onUpdateDecoration({ ...dec, width: Number(e.target.value) })}
                        className="w-full accent-brand-primary cursor-pointer"
                      />
                    </div>

                    {/* Height adjustment */}
                    <div>
                      <span className="text-[10px] uppercase font-mono text-brand-muted block mb-1.5">Alto (px): {dec.height}</span>
                      <input
                        type="range"
                        min="10"
                        max="400"
                        value={dec.height}
                        onChange={(e) => onUpdateDecoration({ ...dec, height: Number(e.target.value) })}
                        className="w-full accent-brand-primary cursor-pointer"
                      />
                    </div>

                    {/* Rotation */}
                    <div>
                      <span className="text-[10px] uppercase font-mono text-brand-muted block mb-1.5 font-bold">Rotación ({dec.rotation}°)</span>
                      <button
                        onClick={() => handleRotateDecoration(dec)}
                        className="w-full flex items-center justify-center gap-1.5 bg-brand-surface-low border border-brand-outline hover:bg-brand-surface-highest text-brand-text py-2 rounded text-xs transition-colors cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5 text-brand-primary" />
                        Rotar 45°
                      </button>
                    </div>

                    {/* Plant Model Selection Menu */}
                    {dec.type === 'plant' && (
                      <div className="border-t border-brand-outline/50 pt-4 mt-2">
                        <span className="text-[10px] uppercase font-mono text-brand-muted block mb-2 font-bold flex items-center gap-1">
                          <span>Estilo de Planta (Icono Top-down)</span>
                        </span>
                        <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                          {PLANT_MODELS.map((model) => {
                            const isSelectedModel = (dec.plantModel || 'rosette') === model.id;
                            return (
                              <button
                                key={model.id}
                                type="button"
                                onClick={() => onUpdateDecoration({ ...dec, plantModel: model.id })}
                                className={`flex flex-col items-center justify-between p-2 rounded-xl border transition-all text-center cursor-pointer relative group bg-brand-surface-low/50 hover:bg-brand-surface-low
                                  ${isSelectedModel 
                                    ? 'border-brand-primary ring-1 ring-brand-primary/50 bg-brand-primary/5' 
                                    : 'border-brand-outline hover:border-brand-primary/40'
                                  }`}
                              >
                                <div className="w-12 h-12 flex items-center justify-center p-1 rounded-full mb-1 border" style={{ background: 'var(--planta-fondo)', borderColor: 'var(--planta-maceta)' }}>
                                  {model.render(isSelectedModel ? "text-brand-primary" : "text-[color:var(--planta-hoja)]")}
                                </div>
                                <div className="text-[9px] font-sans font-bold text-brand-text truncate w-full leading-tight">
                                  {model.name}
                                </div>
                                <div className="text-[7px] text-brand-muted font-sans line-clamp-1 w-full leading-tight mt-0.5">
                                  {model.description}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Danger Zone: Delete */}
            <div className="pt-4 border-t border-brand-outline mt-6">
              <button
                onClick={() => {
                  if (confirm('¿Estás seguro de que quieres eliminar esta decoración?')) {
                    onDeleteDecoration(editingDecorationId);
                    setEditingDecorationId(null);
                  }
                }}
                className="w-full flex items-center justify-center gap-1.5 bg-brand-secondary/10 border border-brand-secondary/20 hover:bg-brand-secondary/25 text-brand-secondary py-2 rounded text-xs transition-colors font-sans cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar Decoración
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Leyenda: la misma muestra de tablero que en el plano, para que se
          entienda sin depender del color. */}
      <div className="px-4 py-2.5 bg-brand-surface-low border-t border-brand-outline flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-sans text-brand-text-dim">
        {([
          ['mesa-libre', 'Libre'],
          ['mesa-reservada', 'Reservada'],
          ['mesa-ocupada', 'Ocupada'],
          ['mesa-fuera', 'Fuera de servicio'],
        ] as const).map(([clase, texto]) => (
          <div key={clase} className={`flex items-center gap-1.5 ${clase}`} style={{ opacity: 1 }}>
            <svg viewBox="0 0 20 14" className="w-5 h-3.5" aria-hidden="true">
              <rect
                x="1.5"
                y="1.5"
                width="17"
                height="11"
                rx="2.5"
                style={{
                  fill: clase === 'mesa-fuera' ? 'url(#mesa-rayado)' : 'var(--mesa-fill)',
                  fillOpacity: 'var(--mesa-fill-op)' as any,
                  stroke: 'var(--mesa-stroke)',
                  strokeWidth: 'var(--mesa-trazo, 1.4px)',
                }}
              />
            </svg>
            <span>{texto}</span>
          </div>
        ))}
        <div className="ml-auto hidden sm:flex items-center gap-1.5 text-[11px] text-brand-muted">
          <CiraSimbolo className="w-3.5 h-3.5" />
          <span className="font-display tracking-[0.12em] uppercase">Cira · Plano de sala</span>
        </div>
      </div>
    </div>
  );
};
