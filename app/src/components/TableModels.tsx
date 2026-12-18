import React from 'react';
import type { TableShape } from '../types';

/**
 * Catálogo de muebles del plano, vistos desde arriba.
 *
 * Antes una mesa era una caja de CSS con un borde de color: un reservado y una
 * mesa alta de barra se dibujaban igual. Sobre un plano eso no vale, porque lo
 * que se busca de un vistazo es "dónde puedo sentar a seis" y eso se ve en el
 * mueble, no en un número.
 *
 * Convenio de dibujo, el de los planos de arquitecto: relleno plano, contorno
 * fino y sillas separadas del canto de la mesa. El color no se fija aquí: el
 * tablero lee las variables `--mesa-*` (las pone el estado de la mesa desde
 * FloorPlan) y los asientos las `--silla-*` (neutras, del tema). Sin esas
 * variables, todo cae a `currentColor`, que es lo que usa el catálogo.
 *
 * Las sillas se dibujan a partir de la capacidad: una mesa de cuatro enseña
 * cuatro sillas. Si alguien cambia el aforo, el dibujo se cambia solo.
 */

export interface TableModelInfo {
  id: string;
  name: string;
  description: string;
  /** Tamaño del mueble en px a zoom 1. Da la proporción del hueco que ocupa. */
  size: { w: number; h: number };
  viewBox: string;
  /** Sillas más allá de este número no caben y se dejan de dibujar. */
  maxSillas: number;
  render: (plazas: number) => React.ReactNode;
}

// Sillas y mesa comparten grosor de trazo para que el conjunto se lea como un mueble.
const TRAZO = 1.6;

/**
 * Tablero de la mesa. Lleva el ESTADO: el color lo ponen las variables
 * `--mesa-*` que fija el contenedor según esté libre, reservada, ocupada o
 * fuera de servicio (ver `.mesa-*` en FloorPlan). Va en `style` y no en
 * atributos porque un atributo SVG no entiende `var()`.
 */
const tablero = {
  style: {
    fill: 'var(--mesa-fill, currentColor)',
    fillOpacity: 'var(--mesa-fill-op, 0.22)',
    stroke: 'var(--mesa-stroke, currentColor)',
    strokeWidth: 'var(--mesa-trazo, 1.6px)',
  } as React.CSSProperties,
};

/**
 * Asiento (silla, banco, taburete). Siempre neutro, sea cual sea el estado:
 * así el estado se lee en el tablero y las sillas no compiten con él.
 */
const asiento = {
  style: {
    fill: 'var(--silla-fill, currentColor)',
    fillOpacity: 'var(--silla-fill-op, 0.13)',
    stroke: 'var(--silla-stroke, currentColor)',
    strokeWidth: TRAZO,
  } as React.CSSProperties,
};

/** Respaldo: la línea gruesa del lado de fuera del asiento. */
const respaldo = {
  style: { stroke: 'var(--silla-stroke, currentColor)' } as React.CSSProperties,
  strokeWidth: 3,
  strokeLinecap: 'round' as const,
  fill: 'none',
};

/**
 * Una silla. Se dibuja mirando hacia arriba y el respaldo es la línea gruesa
 * del fondo; girándola, el respaldo queda siempre en el lado de fuera.
 */
const Silla: React.FC<{ x: number; y: number; giro?: number; ancho?: number }> = ({
  x,
  y,
  giro = 0,
  ancho = 13,
}) => {
  const a = ancho / 2;
  return (
    <g transform={`translate(${x} ${y}) rotate(${giro})`}>
      <rect x={-a} y={-4.5} width={ancho} height={9.5} rx={3} {...asiento} />
      {/* Respaldo curvo, un poco más ancho que el asiento: es lo que hace
          que se lea como silla vista desde arriba y no como una caja. */}
      <path d={`M ${-a - 0.5} -4 Q 0 -8.5 ${a + 0.5} -4`} {...respaldo} />
    </g>
  );
};

/** Taburete: sin respaldo, que es lo que lo distingue de una silla. */
const Taburete: React.FC<{ x: number; y: number; r?: number }> = ({ x, y, r = 5 }) => (
  <g>
    <circle cx={x} cy={y} r={r} {...asiento} />
    <circle cx={x} cy={y} r={r * 0.35} style={{ fill: 'var(--silla-stroke, currentColor)' }} fillOpacity={0.5} />
  </g>
);

/** Reparte n sillas alrededor de un círculo, empezando arriba. */
function sillasEnCirculo(n: number, cx: number, cy: number, radio: number) {
  return Array.from({ length: n }, (_, i) => {
    const ang = (360 / n) * i;
    const rad = (ang * Math.PI) / 180;
    return (
      <Silla
        key={i}
        x={cx + radio * Math.sin(rad)}
        y={cy - radio * Math.cos(rad)}
        giro={ang}
      />
    );
  });
}

/**
 * Reparte n sillas por el perímetro de un rectángulo.
 *
 * Se llenan primero los lados largos, que es como se sienta la gente de verdad;
 * las cabeceras solo cuando ya no caben más a los lados.
 */
function sillasEnRectangulo(
  n: number,
  x: number,
  y: number,
  w: number,
  h: number,
  hueco: number
) {
  const porLado = Math.ceil(n / 2);
  const cabeceras = Math.max(0, n - porLado * 2);
  const arriba = Math.ceil((n - cabeceras) / 2);
  const abajo = n - cabeceras - arriba;

  const enLinea = (cuantas: number, cb: (i: number, t: number) => React.ReactNode) =>
    Array.from({ length: cuantas }, (_, i) => cb(i, (i + 1) / (cuantas + 1)));

  return (
    <>
      {enLinea(arriba, (i, t) => (
        <Silla key={`a${i}`} x={x + w * t} y={y - hueco} giro={0} />
      ))}
      {enLinea(abajo, (i, t) => (
        <Silla key={`b${i}`} x={x + w * t} y={y + h + hueco} giro={180} />
      ))}
      {cabeceras > 0 && <Silla key="i" x={x - hueco} y={y + h / 2} giro={270} />}
      {cabeceras > 1 && <Silla key="d" x={x + w + hueco} y={y + h / 2} giro={90} />}
    </>
  );
}

/**
 * Contorno de un mueble en L, con el codo arriba a la izquierda.
 *
 * `largo` es lo que mide cada brazo desde el codo; `brazo`, su grosor. Se
 * dibuja de una sola pasada en vez de con dos rectángulos superpuestos: al
 * solaparse, la parte común saldría más oscura y se vería la costura por
 * dentro, que es justo lo que delata un dibujo mal hecho.
 */
function caminoL(x: number, y: number, largo: number, brazo: number) {
  return `M ${x} ${y} H ${x + largo} V ${y + brazo} H ${x + brazo} V ${y + largo} H ${x} Z`;
}

/**
 * Reparte sillas por los cantos de un mueble en L.
 *
 * `dentro` es la cara cóncava (la que mira al centro de la sala) y `fuera` la
 * que va contra las paredes. Un rincón de verdad tiene el banco pegado a la
 * pared y las sillas por el lado de dentro; por eso hay que poder elegir.
 */
function sillasEnL(
  n: number,
  x: number,
  y: number,
  largo: number,
  brazo: number,
  hueco: number,
  cara: 'dentro' | 'fuera'
) {
  const porBrazo = Math.ceil(n / 2);
  const enHorizontal = Math.min(n, porBrazo);
  const enVertical = n - enHorizontal;
  const reparto = (cuantas: number, i: number) => (i + 1) / (cuantas + 1);

  if (cara === 'fuera') {
    return (
      <>
        {Array.from({ length: enHorizontal }, (_, i) => (
          <Silla key={`h${i}`} x={x + largo * reparto(enHorizontal, i)} y={y - hueco} giro={0} />
        ))}
        {Array.from({ length: enVertical }, (_, i) => (
          <Silla key={`v${i}`} x={x - hueco} y={y + largo * reparto(enVertical, i)} giro={270} />
        ))}
      </>
    );
  }

  // Por dentro, los cantos arrancan en el codo: de ahí el desplazamiento.
  const desde = brazo;
  const recorrido = largo - brazo;
  return (
    <>
      {Array.from({ length: enHorizontal }, (_, i) => (
        <Silla
          key={`h${i}`}
          x={x + desde + recorrido * reparto(enHorizontal, i)}
          y={y + brazo + hueco}
          giro={180}
        />
      ))}
      {Array.from({ length: enVertical }, (_, i) => (
        <Silla
          key={`v${i}`}
          x={x + brazo + hueco}
          y={y + desde + recorrido * reparto(enVertical, i)}
          giro={90}
        />
      ))}
    </>
  );
}

export const TABLE_MODELS: TableModelInfo[] = [
  {
    id: 'redonda',
    name: 'Redonda',
    description: 'La de toda la vida, con sillas alrededor',
    size: { w: 78, h: 78 },
    viewBox: '0 0 100 100',
    maxSillas: 10,
    render: (plazas) => (
      <>
        {sillasEnCirculo(Math.min(plazas, 10), 50, 50, 40)}
        <circle cx={50} cy={50} r={26} {...tablero} />
      </>
    ),
  },
  {
    id: 'cuadrada',
    name: 'Cuadrada',
    description: 'Para dos o cuatro, una silla por lado',
    size: { w: 78, h: 78 },
    viewBox: '0 0 100 100',
    maxSillas: 8,
    render: (plazas) => (
      <>
        {sillasEnRectangulo(Math.min(plazas, 8), 28, 28, 44, 44, 11)}
        <rect x={28} y={28} width={44} height={44} rx={4} {...tablero} />
      </>
    ),
  },
  {
    id: 'rectangular',
    name: 'Rectangular',
    description: 'Alargada, con sillas a los lados y en las cabeceras',
    size: { w: 108, h: 74 },
    viewBox: '0 0 150 100',
    maxSillas: 10,
    render: (plazas) => (
      <>
        {sillasEnRectangulo(Math.min(plazas, 10), 32, 32, 86, 36, 11)}
        <rect x={32} y={32} width={86} height={36} rx={4} {...tablero} />
      </>
    ),
  },
  {
    id: 'ovalada',
    name: 'Ovalada',
    description: 'Cantos redondeados, se pasa mejor alrededor',
    size: { w: 108, h: 74 },
    viewBox: '0 0 150 100',
    maxSillas: 10,
    render: (plazas) => (
      <>
        {sillasEnRectangulo(Math.min(plazas, 10), 32, 32, 86, 36, 11)}
        <rect x={32} y={32} width={86} height={36} rx={18} {...tablero} />
      </>
    ),
  },
  {
    id: 'corrida',
    name: 'Corrida',
    description: 'Mesa larga de grupo, para banquetes',
    size: { w: 140, h: 66 },
    viewBox: '0 0 200 100',
    maxSillas: 16,
    render: (plazas) => (
      <>
        {sillasEnRectangulo(Math.min(plazas, 16), 20, 34, 160, 32, 11)}
        <rect x={20} y={34} width={160} height={32} rx={3} {...tablero} />
        {/* La junta del centro: dos tableros unidos, como se montan de verdad. */}
        <path d="M 100 34 L 100 66" style={{ stroke: 'var(--mesa-stroke, currentColor)' }} strokeWidth={1} opacity={0.45} />
      </>
    ),
  },
  {
    id: 'reservado',
    name: 'Reservado',
    description: 'Mesa entre dos bancos corridos',
    size: { w: 100, h: 84 },
    viewBox: '0 0 130 110',
    maxSillas: 8,
    render: () => (
      <>
        {/* Los bancos no se cuentan por sillas: se sienta quien quepa. */}
        <rect x={18} y={10} width={94} height={20} rx={7} {...asiento} />
        <path d="M 18 10 L 112 10" {...respaldo} />
        <rect x={18} y={80} width={94} height={20} rx={7} {...asiento} />
        <path d="M 18 100 L 112 100" {...respaldo} />
        <rect x={26} y={38} width={78} height={34} rx={4} {...tablero} />
      </>
    ),
  },
  {
    id: 'rincon',
    name: 'Rincón',
    description: 'Banco en L contra dos paredes, mesa en el codo',
    size: { w: 104, h: 104 },
    viewBox: '0 0 150 150',
    maxSillas: 10,
    render: () => (
      <>
        {/* Banco corrido pegado a las paredes: aquí no se cuentan sillas, se
            sienta quien quepa, igual que en el reservado. */}
        <path d={caminoL(10, 10, 130, 22)} {...asiento} />
        <path d="M 10 10 H 140 M 10 10 V 140" {...respaldo} />
        <path d={caminoL(38, 38, 100, 26)} {...tablero} />
      </>
    ),
  },
  {
    id: 'esquina-corrida',
    name: 'Esquina corrida',
    description: 'Mesa en L con sillas por los dos cantos',
    size: { w: 104, h: 104 },
    viewBox: '0 0 150 150',
    maxSillas: 14,
    render: (plazas) => {
      const n = Math.min(Math.max(plazas, 2), 14);
      // La mitad por fuera y la mitad por dentro: es una mesa exenta, se
      // ocupan los dos lados.
      const fuera = Math.ceil(n / 2);
      return (
        <>
          {sillasEnL(fuera, 34, 34, 100, 26, 12, 'fuera')}
          {sillasEnL(n - fuera, 34, 34, 100, 26, 12, 'dentro')}
          <path d={caminoL(34, 34, 100, 26)} {...tablero} />
        </>
      );
    },
  },
  {
    id: 'esquina-mixta',
    name: 'Esquina mixta',
    description: 'Banco en L por dentro y sillas por fuera',
    size: { w: 104, h: 104 },
    viewBox: '0 0 150 150',
    maxSillas: 10,
    render: (plazas) => (
      <>
        {/* Las sillas van por el lado de dentro, que es el que queda libre:
            contra la pared está el banco y ahí no cabe nada más. */}
        {sillasEnL(Math.min(Math.max(plazas, 1), 10), 38, 38, 100, 26, 12, 'dentro')}
        <path d={caminoL(10, 10, 130, 22)} {...asiento} />
        <path d="M 10 10 H 140 M 10 10 V 140" {...respaldo} />
        <path d={caminoL(38, 38, 100, 26)} {...tablero} />
      </>
    ),
  },
  {
    id: 'alta',
    name: 'Alta',
    description: 'Mesa alta de pie, con taburetes',
    size: { w: 66, h: 66 },
    viewBox: '0 0 100 100',
    maxSillas: 6,
    render: (plazas) => {
      const n = Math.min(Math.max(plazas, 1), 6);
      return (
        <>
          {Array.from({ length: n }, (_, i) => {
            const rad = ((360 / n) * i * Math.PI) / 180;
            return <Taburete key={i} x={50 + 38 * Math.sin(rad)} y={50 - 38 * Math.cos(rad)} />;
          })}
          <circle cx={50} cy={50} r={22} {...tablero} />
          {/* El pie central, que es lo que la distingue de una mesa normal. */}
          <circle cx={50} cy={50} r={7} style={{ fill: 'var(--mesa-stroke, currentColor)' }} fillOpacity={0.3} />
        </>
      );
    },
  },
  {
    id: 'taburete',
    name: 'Taburete',
    description: 'Un asiento suelto de barra, se reserva por separado',
    size: { w: 34, h: 34 },
    viewBox: '0 0 100 100',
    maxSillas: 1,
    /**
     * Un taburete es UNA plaza y una unidad reservable.
     *
     * El mostrador no se dibuja aquí: es decoración. Si la barra entera fuese
     * una sola mesa, reservar el taburete 2 ocuparía los cuatro, que es justo
     * lo que no se quiere de una barra.
     */
    render: () => (
      <>
        {/* El asiento suelto ES la unidad reservable: lleva el estado. */}
        <circle cx={50} cy={50} r={30} {...tablero} />
        <circle cx={50} cy={50} r={11} style={{ fill: 'var(--mesa-stroke, currentColor)' }} fillOpacity={0.35} />
      </>
    ),
  },
];

/**
 * Siluetas de los muebles que no son mesas (sofá, barra).
 *
 * Se dibujan en vez de usar un icono al uso porque un icono cuadrado metido en
 * una barra de 260×35 sale diminuto y centrado, con el mueble vacío alrededor.
 * Con `preserveAspectRatio="none"` la silueta se estira hasta ocupar el hueco,
 * así que el tamaño que le dé el usuario en el plano significa algo.
 */
export const SiluetaSofa: React.FC = () => (
  <svg viewBox="0 0 100 45" preserveAspectRatio="none" className="w-full h-full" style={{ color: 'var(--sofa)' }}>
    {/* Respaldo arriba, reposabrazos a los lados y tres cojines: es lo que
        hace que se lea como un sofá y no como un rectángulo cualquiera. */}
    <rect x={1} y={1} width={98} height={43} rx={7} fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
    <rect x={1} y={1} width={98} height={12} rx={6} fill="currentColor" fillOpacity={0.32} stroke="currentColor" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
    <rect x={1} y={1} width={12} height={43} rx={6} fill="currentColor" fillOpacity={0.32} stroke="currentColor" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
    <rect x={87} y={1} width={12} height={43} rx={6} fill="currentColor" fillOpacity={0.32} stroke="currentColor" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
    <path d="M 37.7 15 V 42 M 62.3 15 V 42" stroke="currentColor" strokeOpacity={0.45} strokeWidth={1} vectorEffect="non-scaling-stroke" />
  </svg>
);

export const SiluetaBarra: React.FC = () => (
  <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="w-full h-full">
    {/* Encimera maciza, con el canto de servicio en dorado y una línea
        interior que marca el fregadero/zona de trabajo. */}
    <rect x={0.8} y={0.8} width={98.4} height={18.4} rx={2} style={{ fill: 'var(--barra)', stroke: 'var(--barra)' }} fillOpacity={0.88} strokeWidth={1} vectorEffect="non-scaling-stroke" />
    <path d="M 3 6 H 97" style={{ stroke: 'var(--color-brand-surface)' }} strokeOpacity={0.22} strokeWidth={1} vectorEffect="non-scaling-stroke" />
    <path d="M 0.8 18.6 H 99.2" style={{ stroke: 'var(--barra-canto)' }} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
  </svg>
);

/** Las formas de siempre, traducidas al mueble que más se les parece. */
const DESDE_FORMA: Record<TableShape, string> = {
  square: 'cuadrada',
  circle: 'redonda',
  rectangle: 'rectangular',
  // Las mesas que se dieron de alta como "barra" eran asientos sueltos de 1
  // plaza, así que su equivalente es el taburete, no una barra entera.
  bar: 'taburete',
};

/**
 * Modelo de una mesa. Si no tiene ninguno elegido se deduce de su forma, para
 * que las mesas de antes del catálogo se sigan viendo sin tocarlas.
 */
/**
 * Modelos que existieron y ya no.
 *
 * Sin esto, una mesa guardada con un modelo retirado caería en el de por
 * defecto y se convertiría en una mesa cuadrada sin que nadie lo pidiera.
 * `barra` fue una barra entera como mesa única; ahora el mostrador es
 * decoración y cada asiento va suelto.
 */
const RETIRADOS: Record<string, string> = { barra: 'taburete' };

export function modeloDeMesa(model: string | undefined, shape: TableShape): TableModelInfo {
  const pedido = model || DESDE_FORMA[shape] || 'cuadrada';
  const id = RETIRADOS[pedido] || pedido;
  return TABLE_MODELS.find((m) => m.id === id) || TABLE_MODELS[1];
}
