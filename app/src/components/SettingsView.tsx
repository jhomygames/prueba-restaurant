import React, { useEffect, useState } from 'react';
import {
  Store,
  PhoneCall,
  KeyRound,
  Check,
  Loader2,
  AlertCircle,
  Sparkles,
  RefreshCw,
  Sun,
  Moon,
} from 'lucide-react';
import * as api from '../api';
import { RestaurantSettings } from '../api';
import { HorarioServicio } from './HorarioServicio';

interface SettingsViewProps {
  onNotify: (title: string, message: string) => void;
  onRestaurantRenamed: (nombre: string) => void;
  /** Para que el plano recargue los turnos en cuanto cambia el horario. */
  onHorarioGuardado?: () => void;
  theme: 'dark' | 'light';
  onThemeChange: (theme: 'dark' | 'light') => void;
}

type Estado = { tipo: 'ok' | 'error'; texto: string } | null;

const Tarjeta: React.FC<{
  icono: React.ReactNode;
  titulo: string;
  subtitulo: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}> = ({ icono, titulo, subtitulo, badge, children }) => (
  <div className="bg-brand-surface border border-brand-outline rounded-2xl overflow-hidden">
    <div className="px-5 py-4 bg-brand-surface-low border-b border-brand-outline flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-brand-primary/10 border border-brand-primary/20 flex items-center justify-center text-brand-primary">
          {icono}
        </div>
        <div>
          <h3 className="font-display leading-none text-xl text-brand-text">{titulo}</h3>
          <p className="text-[10px] text-brand-muted">{subtitulo}</p>
        </div>
      </div>
      {badge}
    </div>
    <div className="p-5 space-y-4">{children}</div>
  </div>
);

const Badge: React.FC<{ activo: boolean; textoActivo: string }> = ({ activo, textoActivo }) => (
  <span
    className={`text-[10px] font-mono font-bold px-2 py-1 rounded-full border whitespace-nowrap ${
      activo
        ? 'bg-brand-success/10 text-brand-success border-brand-success/30'
        : 'bg-brand-surface-high text-brand-muted border-brand-outline'
    }`}
  >
    {activo ? textoActivo : 'Sin configurar'}
  </span>
);

const Campo: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  hint?: string;
}> = ({ label, value, onChange, type = 'text', placeholder, hint }) => (
  <div>
    <label className="text-[10px] uppercase font-mono text-brand-muted block mb-1">{label}</label>
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="w-full bg-brand-surface-low border border-brand-outline rounded-lg px-3 py-2 text-xs text-brand-text font-sans focus:outline-none focus:border-brand-primary"
    />
    {hint && <p className="text-[9px] text-brand-muted/70 mt-1">{hint}</p>}
  </div>
);

const Aviso: React.FC<{ estado: Estado }> = ({ estado }) =>
  estado ? (
    <div
      className={`flex items-start gap-2 rounded-lg p-2.5 text-[11px] border ${
        estado.tipo === 'ok'
          ? 'bg-brand-success/10 border-brand-success/25 text-brand-success'
          : 'bg-brand-danger/10 border-brand-danger/25 text-brand-danger'
      }`}
    >
      {estado.tipo === 'ok' ? (
        <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      ) : (
        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      )}
      <span className="leading-relaxed">{estado.texto}</span>
    </div>
  ) : null;

export const SettingsView: React.FC<SettingsViewProps> = ({ onNotify, onRestaurantRenamed, onHorarioGuardado, theme, onThemeChange }) => {
  const [settings, setSettings] = useState<RestaurantSettings | null>(null);
  const [cargando, setCargando] = useState(true);

  // Restaurante
  const [nombre, setNombre] = useState('');
  const [reviewUrl, setReviewUrl] = useState('');
  const [staffWhatsApp, setStaffWhatsApp] = useState('');
  const [estadoLocal, setEstadoLocal] = useState<Estado>(null);
  const [guardandoLocal, setGuardandoLocal] = useState(false);

  // Vapi
  const [vapiKey, setVapiKey] = useState('');
  const [estadoVoz, setEstadoVoz] = useState<Estado>(null);
  const [ocupadoVoz, setOcupadoVoz] = useState<string | null>(null);
  // Agentes de la cuenta de Vapi de la última clave probada. null = sin probar.
  const [assistants, setAssistants] = useState<api.VapiAssistant[] | null>(null);

  // Cuenta
  const [passActual, setPassActual] = useState('');
  const [passNueva, setPassNueva] = useState('');
  const [estadoPass, setEstadoPass] = useState<Estado>(null);

  const aplicar = (s: RestaurantSettings) => {
    setSettings(s);
    setNombre(s.nombre);
    setReviewUrl(s.googleReviewUrl || '');
    setStaffWhatsApp(s.staffWhatsApp || '');
  };

  useEffect(() => {
    api
      .fetchSettings()
      .then(aplicar)
      .catch((e) => setEstadoLocal({ tipo: 'error', texto: e.message }))
      .finally(() => setCargando(false));
  }, []);

  const guardarLocal = async () => {
    setGuardandoLocal(true);
    setEstadoLocal(null);
    try {
      const s = await api.saveSettings({ nombre, googleReviewUrl: reviewUrl, staffWhatsApp });
      aplicar(s);
      onRestaurantRenamed(s.nombre);
      setEstadoLocal({ tipo: 'ok', texto: 'Datos guardados. El agente usará el nombre nuevo en menos de un minuto.' });
      onNotify('Configuración guardada', `Datos del restaurante actualizados (${s.nombre}).`);
    } catch (e: any) {
      setEstadoLocal({ tipo: 'error', texto: e.message });
    } finally {
      setGuardandoLocal(false);
    }
  };

  /**
   * Comprueba una clave sin guardarla. Vapi entrega dos claves con la misma
   * forma (UUID) y su error no dice cuál toca, así que probar antes de guardar
   * evita ir pisando la anterior a ciegas en cada intento.
   */
  const probarClave = async () => {
    const clave = vapiKey.trim();
    if (!clave) {
      setEstadoVoz({ tipo: 'error', texto: 'Escribe una clave para probarla.' });
      return;
    }
    setOcupadoVoz('probe');
    setEstadoVoz(null);
    setAssistants(null);
    try {
      const r = await api.probeVapiKey(clave);
      setAssistants(r.assistants || []);
      setEstadoVoz({
        tipo: 'ok',
        texto:
          `${r.mensaje} ` +
          (r.configuradoEstaEnLaCuenta
            ? 'El agente configurado pertenece a esta cuenta.'
            : 'OJO: el agente configurado NO está en esta cuenta — elige uno de la lista.'),
      });
    } catch (e: any) {
      setAssistants(null);
      // El backend manda un diagnóstico útil dentro del cuerpo del error; si
      // viene, se muestra la pista en vez del JSON crudo, que no dice nada.
      let texto = e.message as string;
      const json = texto.slice(texto.indexOf('{'));
      try {
        const d = JSON.parse(json);
        if (d.pista) {
          texto = d.pista;
          if (Array.isArray(d.sondas)) {
            texto += ` (respuestas de Vapi: ${d.sondas.map((s: any) => `${s.recurso} → ${s.status}`).join(', ')})`;
          }
        }
      } catch {
        /* si no es JSON, se muestra el mensaje tal cual */
      }
      setEstadoVoz({ tipo: 'error', texto });
    } finally {
      setOcupadoVoz(null);
    }
  };

  /** Apunta el local a un agente concreto de la cuenta que se acaba de probar. */
  const elegirAssistant = async (id: string) => {
    setOcupadoVoz('assistant');
    setEstadoVoz(null);
    try {
      const s = await api.setVapiAssistant(id, vapiKey.trim() || undefined);
      aplicar(s);
      setVapiKey('');
      setAssistants(null);
      setEstadoVoz({ tipo: 'ok', texto: 'Agente vinculado a este restaurante.' });
    } catch (e: any) {
      setEstadoVoz({ tipo: 'error', texto: e.message });
    } finally {
      setOcupadoVoz(null);
    }
  };

  const guardarVapiKey = async () => {
    setOcupadoVoz('key');
    setEstadoVoz(null);
    try {
      const s = await api.saveVapiKey(vapiKey.trim() || null);
      aplicar(s);
      setVapiKey('');
      setEstadoVoz({
        tipo: 'ok',
        texto: s.voz.apiKeyPropia
          ? 'API key guardada y cifrada.'
          : 'Se usará la configuración central de voz.',
      });
    } catch (e: any) {
      setEstadoVoz({ tipo: 'error', texto: e.message });
    } finally {
      setOcupadoVoz(null);
    }
  };

  const crearAgente = async () => {
    setOcupadoVoz('provision');
    setEstadoVoz(null);
    try {
      const s = await api.provisionVapi();
      aplicar(s);
      setEstadoVoz({
        tipo: 'ok',
        texto: s.aviso || `Agente de voz creado${s.voz.telefono ? ` y número asignado: ${s.voz.telefono}` : ''}.`,
      });
      onNotify('Agente de voz creado', `${s.nombre} ya tiene recepcionista telefónica.`);
    } catch (e: any) {
      setEstadoVoz({ tipo: 'error', texto: e.message });
    } finally {
      setOcupadoVoz(null);
    }
  };

  const sincronizarPrompt = async () => {
    setOcupadoVoz('sync');
    setEstadoVoz(null);
    try {
      await api.syncVapiPrompt();
      setEstadoVoz({ tipo: 'ok', texto: 'Instrucciones del agente actualizadas en Vapi.' });
    } catch (e: any) {
      setEstadoVoz({ tipo: 'error', texto: e.message });
    } finally {
      setOcupadoVoz(null);
    }
  };

  const probarVoz = async () => {
    setOcupadoVoz('test');
    setEstadoVoz(null);
    try {
      const r = await api.testVapi();
      setEstadoVoz({ tipo: 'ok', texto: `Conexión correcta: "${r.nombre}" (modelo ${r.modelo}).` });
    } catch (e: any) {
      setEstadoVoz({ tipo: 'error', texto: e.message });
    } finally {
      setOcupadoVoz(null);
    }
  };

  const cambiarPassword = async () => {
    setEstadoPass(null);
    if (passNueva.length < 8) {
      setEstadoPass({ tipo: 'error', texto: 'La contraseña nueva debe tener al menos 8 caracteres.' });
      return;
    }
    try {
      await api.changePassword(passActual, passNueva);
      setPassActual('');
      setPassNueva('');
      setEstadoPass({ tipo: 'ok', texto: 'Contraseña actualizada.' });
    } catch (e: any) {
      setEstadoPass({ tipo: 'error', texto: 'No se pudo cambiar (¿contraseña actual incorrecta?).' });
    }
  };

  if (cargando) {
    return (
      <div className="bg-brand-surface border border-brand-outline rounded-2xl p-10 flex items-center justify-center gap-2 text-brand-muted text-sm">
        <Loader2 className="w-4 h-4 animate-spin" /> Cargando configuración…
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="bg-brand-surface border border-brand-outline rounded-2xl p-6">
        <Aviso estado={estadoLocal} />
      </div>
    );
  }

  const btn =
    'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans font-bold cursor-pointer transition-all disabled:opacity-50';

  return (
    <div className="space-y-5 overflow-y-auto">
      {/* --- Horario de servicio --- */}
      {/* Va la primera porque es lo que más se consulta y lo que más cambia. */}
      <HorarioServicio onNotify={onNotify} onHorarioGuardado={onHorarioGuardado} />

      {/* --- Restaurante --- */}
      <Tarjeta
        icono={<Store className="w-4 h-4" />}
        titulo="Restaurante"
        subtitulo="Datos del local que usa el agente al atender"
        badge={
          <span className="text-[10px] font-mono text-brand-muted bg-brand-surface-high border border-brand-outline px-2 py-1 rounded-full">
            {settings.slug}
          </span>
        }
      >
        <Campo label="Nombre del restaurante" value={nombre} onChange={setNombre} hint="María lo dirá al contestar el teléfono." />
        <Campo label="URL de reseñas de Google" value={reviewUrl} onChange={setReviewUrl} placeholder="https://g.page/..." hint="Se envía a los clientes tras su visita." />
        <Campo label="WhatsApp del encargado" value={staffWhatsApp} onChange={setStaffWhatsApp} placeholder="+34600000000" hint="Recibe los avisos cuando el agente transfiere a un humano." />
        <Aviso estado={estadoLocal} />
        <button onClick={guardarLocal} disabled={guardandoLocal} className={`${btn} bg-brand-primary text-brand-surface hover:bg-brand-primary/90`}>
          {guardandoLocal ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Guardar cambios
        </button>
      </Tarjeta>

      {/* --- Voz (Vapi) --- */}
      <Tarjeta
        icono={<PhoneCall className="w-4 h-4" />}
        titulo="Agente de Voz (Vapi)"
        subtitulo="Recepcionista telefónica 24/7 de este local"
        badge={<Badge activo={settings.voz.configured} textoActivo={settings.voz.telefono ? `Activo · ${settings.voz.telefono}` : 'Activo'} />}
      >
        {settings.voz.telefono && (
          <div className="bg-brand-surface-low border border-brand-outline rounded-xl p-3 text-center">
            <span className="text-[10px] uppercase font-mono text-brand-muted block">Teléfono del restaurante</span>
            <strong className="text-brand-primary font-mono text-lg">{settings.voz.telefono}</strong>
          </div>
        )}

        <Campo
          label={settings.voz.apiKeyPropia ? `API key PRIVADA (guardada: ${settings.voz.apiKeyMasked})` : 'API key PRIVADA de Vapi (opcional)'}
          value={vapiKey}
          onChange={setVapiKey}
          type="password"
          placeholder={settings.voz.apiKeyPropia ? 'Escribe una nueva para reemplazarla' : 'Déjalo vacío para usar la cuenta central'}
          // Vapi da dos claves con el mismo aspecto (UUID) y solo la privada
          // sirve aquí. Decirlo en el propio campo evita el 401 que da la
          // pública, cuyo mensaje de error no aclara cuál es cuál.
          hint="En Vapi → API Keys hay dos claves: pega la PRIVADA (la pública da error 401). Se guarda cifrada."
        />

        <div className="flex flex-wrap gap-2">
          <button onClick={probarClave} disabled={ocupadoVoz !== null} className={`${btn} bg-brand-surface-high border border-brand-outline text-brand-text hover:border-brand-primary/40`}>
            {ocupadoVoz === 'probe' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 text-brand-primary" />} Probar clave sin guardar
          </button>
          <button onClick={guardarVapiKey} disabled={ocupadoVoz !== null} className={`${btn} bg-brand-surface-high border border-brand-outline text-brand-text hover:border-brand-primary/40`}>
            {ocupadoVoz === 'key' ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4 text-brand-primary" />} Guardar key
          </button>

          {!settings.voz.configured ? (
            <button onClick={crearAgente} disabled={ocupadoVoz !== null} className={`${btn} bg-brand-primary text-brand-surface hover:bg-brand-primary/90`}>
              {ocupadoVoz === 'provision' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Crear agente de voz
            </button>
          ) : (
            <>
              <button onClick={sincronizarPrompt} disabled={ocupadoVoz !== null} className={`${btn} bg-brand-surface-high border border-brand-outline text-brand-text hover:border-brand-primary/40`}>
                {ocupadoVoz === 'sync' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4 text-brand-primary" />} Sincronizar instrucciones
              </button>
              <button onClick={probarVoz} disabled={ocupadoVoz !== null} className={`${btn} bg-brand-surface-high border border-brand-outline text-brand-text hover:border-brand-primary/40`}>
                {ocupadoVoz === 'test' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 text-brand-primary" />} Probar conexión
              </button>
            </>
          )}
        </div>

        {/* Agentes de la cuenta que se acaba de probar. Permite apuntar el
            local a uno ya existente, que es el caso cuando cada restaurante
            trae su propia cuenta de Vapi con su agente ya hecho. */}
        {assistants && (
          <div className="mt-3 rounded-lg border border-brand-outline bg-brand-surface-high p-3">
            <p className="text-xs uppercase tracking-wide text-brand-text-dim mb-2">
              Agentes en esa cuenta de Vapi
            </p>
            {assistants.length === 0 ? (
              <p className="text-sm text-brand-text-dim">
                La cuenta no tiene ningún agente todavía. Guarda la clave y pulsa «Crear agente de voz».
              </p>
            ) : (
              <ul className="space-y-1.5">
                {assistants.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 text-sm">
                      <span className="block truncate text-brand-text">{a.nombre || '(sin nombre)'}</span>
                      <span className="block truncate font-mono text-[11px] text-brand-text-dim">{a.id}</span>
                    </span>
                    {a.esElConfigurado ? (
                      <span className="shrink-0 text-xs text-brand-primary">actual</span>
                    ) : (
                      <button
                        onClick={() => elegirAssistant(a.id)}
                        disabled={ocupadoVoz !== null}
                        className="shrink-0 rounded-md border border-brand-outline px-2 py-1 text-xs text-brand-text hover:border-brand-primary/40"
                      >
                        {ocupadoVoz === 'assistant' ? '…' : 'Usar este'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <Aviso estado={estadoVoz} />
      </Tarjeta>

      {/* --- Apariencia --- */}
      <Tarjeta icono={<Sun className="w-4 h-4" />} titulo="Apariencia" subtitulo="Cómo se ve el panel en este navegador">
        <div className="flex items-center justify-between p-2.5 bg-brand-surface-low border border-brand-outline rounded-xl">
          <div>
            <p className="text-xs font-sans font-bold text-brand-text">Tema</p>
            <p className="text-[10px] text-brand-muted mt-0.5">Se guarda en este navegador, no afecta a otros dispositivos.</p>
          </div>
          <div className="flex gap-0.5 p-0.5 bg-brand-surface border border-brand-outline rounded-lg">
            <button
              type="button"
              onClick={() => onThemeChange('light')}
              title="Modo claro"
              className={`px-2.5 py-1.5 rounded-md text-[10px] font-mono font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                theme === 'light' ? 'bg-brand-primary/20 text-brand-primary' : 'text-brand-muted hover:text-brand-text'
              }`}
            >
              <Sun className="w-3.5 h-3.5" /> CLARO
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('dark')}
              title="Modo oscuro"
              className={`px-2.5 py-1.5 rounded-md text-[10px] font-mono font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                theme === 'dark' ? 'bg-brand-primary/20 text-brand-primary' : 'text-brand-muted hover:text-brand-text'
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> OSCURO
            </button>
          </div>
        </div>
      </Tarjeta>

      {/* --- Cuenta --- */}
      <Tarjeta icono={<KeyRound className="w-4 h-4" />} titulo="Cuenta" subtitulo="Tu acceso al panel">
        <Campo label="Contraseña actual" value={passActual} onChange={setPassActual} type="password" />
        <Campo label="Contraseña nueva" value={passNueva} onChange={setPassNueva} type="password" hint="Mínimo 8 caracteres." />
        <Aviso estado={estadoPass} />
        <button onClick={cambiarPassword} className={`${btn} bg-brand-primary text-brand-surface hover:bg-brand-primary/90`}>
          <Check className="w-4 h-4" /> Cambiar contraseña
        </button>
      </Tarjeta>
    </div>
  );
};
