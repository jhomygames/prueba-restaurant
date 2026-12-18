import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';

/**
 * Símbolo de Cira: dos arcos concéntricos y un punto dorado.
 *
 * PROVISIONAL. Está dibujado a partir de la descripción de la marca porque el
 * SVG oficial aún no está en el repo. Cuando llegue, se sustituyen estos tres
 * trazos (y `public/cira-simbolo.svg` / `public/cira-favicon.svg`) por los
 * oficiales; nadie más dibuja el símbolo, así que no hay que tocar nada fuera
 * de este archivo y de esos dos.
 *
 * Los arcos usan `currentColor` para que el símbolo funcione en claro y en
 * oscuro; el punto es siempre el dorado de marca.
 */
export const CiraSimbolo: React.FC<{ className?: string; titulo?: string }> = ({
  className = 'w-8 h-8',
  titulo,
}) => (
  <svg
    viewBox="0 0 64 64"
    className={className}
    role={titulo ? 'img' : undefined}
    aria-label={titulo}
    aria-hidden={titulo ? undefined : true}
  >
    <path
      d="M 50.39 16.57 A 24 24 0 1 0 50.39 47.43"
      fill="none"
      stroke="currentColor"
      strokeWidth={6}
      strokeLinecap="round"
    />
    <path
      d="M 40.03 20.53 A 14 14 0 1 0 40.03 43.47"
      fill="none"
      stroke="currentColor"
      strokeOpacity={0.72}
      strokeWidth={5}
      strokeLinecap="round"
    />
    <circle cx={32} cy={32} r={5} fill="var(--color-cira-dorado)" />
  </svg>
);

/** Símbolo + palabra «Cira» en Saira Extra Condensed. */
export const CiraWordmark: React.FC<{ tamano?: 'sm' | 'md' | 'lg'; className?: string }> = ({
  tamano = 'md',
  className = '',
}) => {
  const simbolo = { sm: 'w-6 h-6', md: 'w-8 h-8', lg: 'w-14 h-14' }[tamano];
  const texto = { sm: 'text-xl', md: 'text-[28px]', lg: 'text-5xl' }[tamano];
  return (
    <span className={`inline-flex items-center gap-2 text-brand-text ${className}`}>
      <CiraSimbolo className={simbolo} />
      <span className={`font-display uppercase leading-none tracking-[0.06em] ${texto}`}>Cira</span>
    </span>
  );
};

/**
 * Aviso de estado. Un error SIEMPRE se dice con icono y texto, nunca solo con
 * color: el rojo de error y la terracota de marca se parecen demasiado (1,3:1)
 * y hay quien no distingue el rojo del verde.
 */
export const Aviso: React.FC<{
  tipo?: 'error' | 'exito' | 'info';
  titulo?: string;
  children?: React.ReactNode;
  className?: string;
  compacto?: boolean;
}> = ({ tipo = 'error', titulo, children, className = '', compacto = false }) => {
  const estilo = {
    error: 'bg-brand-danger/10 border-brand-danger/40 text-brand-danger',
    exito: 'bg-brand-success/10 border-brand-success/40 text-brand-success',
    info: 'bg-brand-surface-low border-brand-outline text-brand-text-dim',
  }[tipo];
  const Icono = { error: AlertTriangle, exito: CheckCircle2, info: Info }[tipo];
  const etiqueta = titulo ?? { error: 'Error', exito: 'Hecho', info: '' }[tipo];
  return (
    <div
      role={tipo === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2 border rounded-lg ${compacto ? 'p-2 text-[11px]' : 'p-2.5 text-xs'} ${estilo} ${className}`}
    >
      <Icono className={`${compacto ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0 mt-[1px]`} aria-hidden="true" />
      <div className="leading-snug">
        {etiqueta && <span className="font-semibold">{etiqueta}{children ? ': ' : ''}</span>}
        {children && <span className="text-brand-text">{children}</span>}
      </div>
    </div>
  );
};
