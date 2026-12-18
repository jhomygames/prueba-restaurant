-- =============================================================================
-- Cira · esquema de la base de datos (Supabase / PostgreSQL 15+)
--
-- Fuente única del esquema. Hasta diciembre de 2026 el esquema solo existía en
-- la consola de Supabase; este fichero se reconstruyó a partir de lo que el
-- código lee y escribe (src/services/repo/*, src/routes/staffApi.js,
-- src/routes/settingsApi.js, src/services/horario.js), no de un volcado de la
-- base de producción, a la que no se tocó.
--
-- Es IDEMPOTENTE: se puede ejecutar varias veces sobre la misma base. Crea lo
-- que falta y no borra nada. Los datos de demostración van aparte, en
-- supabase/seed-demo.sql.
--
--   psql "$DATABASE_URL" -f supabase/schema.sql
--   psql "$DATABASE_URL" -f supabase/seed-demo.sql
--
-- Reglas de diseño:
--  * Una sola base para todos los restaurantes. Cada tabla con datos de un
--    local lleva la columna `restaurante` (el slug). El aislamiento lo
--    garantiza el código: src/services/supabaseClient.js exige el restaurante
--    en cada consulta y lo añade a cada filtro.
--  * Protección de filas (RLS) activada en todas las tablas y SIN políticas:
--    solo la clave de servicio (la que usa el backend) lee y escribe. La clave
--    pública no ve nada, que es lo correcto con nombres y teléfonos.
--  * Nombres de columnas en castellano, como los usa el código. Los estados de
--    reserva van en inglés porque así los espera el panel.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Directorio de restaurantes
-- ---------------------------------------------------------------------------
create table if not exists public.restaurantes (
  id                    bigint generated always as identity primary key,
  slug                  text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nombre                text not null,
  activo                boolean not null default true,
  zona_horaria          text not null default 'Europe/Madrid',
  -- Prefijo que se añade a un teléfono dictado sin él.
  prefijo_telefono      text not null default '+34',
  -- Minutos que se supone que una mesa queda ocupada por una reserva sin
  -- duración propia. Lo usa el cálculo de solapes.
  duracion_reserva_min  smallint not null default 120 check (duracion_reserva_min between 15 and 480),
  direccion             text,
  telefono_publico      text,
  email                 text,
  -- Agente de voz (Vapi). La clave va cifrada con TENANT_SECRETS_KEY.
  vapi_assistant_id     text,
  vapi_telefono         text,
  vapi_api_key_enc      text,
  vapi_guion_externo    boolean not null default false,
  staff_whatsapp        text,
  google_review_url     text,
  created_at            timestamptz not null default now()
);

-- Usuarios del panel. Tiene columna `restaurante`, pero el login busca por
-- email antes de saber de qué local es quien entra: por eso el cliente la
-- trata como tabla sin filtro de tenant (TABLAS_SIN_TENANT).
create table if not exists public.usuarios (
  id             bigint generated always as identity primary key,
  email          text not null unique check (email = lower(email)),
  password_hash  text not null,
  nombre_staff   text,
  rol            text not null default 'staff' check (rol in ('owner', 'staff')),
  activo         boolean not null default true,
  restaurante    text not null references public.restaurantes (slug) on update cascade on delete cascade,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Horario de servicio
-- ---------------------------------------------------------------------------
create table if not exists public.turnos (
  id           bigint generated always as identity primary key,
  restaurante  text not null references public.restaurantes (slug) on update cascade on delete cascade,
  nombre       text not null,
  hora_inicio  time not null,
  -- Última hora a la que se ADMITE una reserva en este turno, no la de cierre.
  hora_fin     time not null,
  -- 1 = lunes … 7 = domingo (no el 0 = domingo de JavaScript).
  dias         smallint[] not null default '{1,2,3,4,5,6,7}',
  activo       boolean not null default true,
  created_at   timestamptz not null default now(),
  -- Los turnos que cruzan medianoche quedan fuera de alcance a propósito.
  check (hora_inicio < hora_fin),
  check (dias <@ array[1,2,3,4,5,6,7]::smallint[])
);
create index if not exists turnos_restaurante_idx on public.turnos (restaurante);

-- ---------------------------------------------------------------------------
-- Plano: plantas, mesas y decoración
-- ---------------------------------------------------------------------------
create table if not exists public.plantas (
  id           bigint generated always as identity primary key,
  restaurante  text not null references public.restaurantes (slug) on update cascade on delete cascade,
  nombre       text not null,
  orden        integer not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists plantas_restaurante_idx on public.plantas (restaurante);

create table if not exists public.mesas (
  id           bigint generated always as identity primary key,
  restaurante  text not null references public.restaurantes (slug) on update cascade on delete cascade,
  nombre       text not null,
  capacidad    smallint not null check (capacidad > 0),
  zona         text not null default 'Interior',
  -- Estado del servicio en curso, no del calendario. Solo «Fuera de servicio»
  -- es permanente.
  estado       text not null default 'Libre'
               check (estado in ('Libre', 'Reservada', 'Ocupada', 'Fuera de servicio')),
  -- Posición en el plano, en % del lienzo.
  pos_x        numeric not null default 50,
  pos_y        numeric not null default 50,
  forma        text not null default 'square',
  -- Mueble del catálogo del panel. Vacío = se deduce de `forma`.
  modelo       text,
  rotacion     numeric not null default 0,
  planta_id    bigint references public.plantas (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists mesas_restaurante_idx on public.mesas (restaurante);

create table if not exists public.decoraciones (
  id             bigint generated always as identity primary key,
  restaurante    text not null references public.restaurantes (slug) on update cascade on delete cascade,
  nombre         text not null default '',
  tipo           text not null default 'plant'
                 check (tipo in ('wall', 'furniture', 'plant', 'bar_counter')),
  pos_x          numeric not null default 50,
  pos_y          numeric not null default 50,
  -- En píxeles del lienzo.
  ancho          numeric not null default 40,
  alto           numeric not null default 40,
  rotacion       numeric not null default 0,
  modelo_planta  text,
  planta_id      bigint references public.plantas (id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists decoraciones_restaurante_idx on public.decoraciones (restaurante);

-- ---------------------------------------------------------------------------
-- Carta e información del local (lo que el agente responde sin herramientas)
-- ---------------------------------------------------------------------------
create table if not exists public.carta (
  id           bigint generated always as identity primary key,
  restaurante  text not null references public.restaurantes (slug) on update cascade on delete cascade,
  nombre       text not null,
  categoria    text not null default '',
  descripcion  text not null default '',
  precio       numeric(8, 2) check (precio is null or precio >= 0),
  -- Nombres oficiales de los 14 alérgenos, tal como los usan el panel y
  -- src/services/allergens.js: Gluten, Crustáceos, Huevos, Pescado,
  -- Cacahuetes, Soja, Lácteos, Frutos de cáscara, Apio, Mostaza, Sésamo,
  -- Sulfitos, Altramuces, Moluscos.
  alergenos    text[] not null default '{}',
  destacado    boolean not null default false,
  disponible   boolean not null default true,
  orden        integer not null default 0,
  created_at   timestamptz not null default now(),
  check (alergenos <@ array[
    'Gluten', 'Crustáceos', 'Huevos', 'Pescado', 'Cacahuetes', 'Soja', 'Lácteos',
    'Frutos de cáscara', 'Apio', 'Mostaza', 'Sésamo', 'Sulfitos', 'Altramuces', 'Moluscos'
  ]::text[])
);
create index if not exists carta_restaurante_idx on public.carta (restaurante, orden);

-- Preguntas frecuentes e información práctica del local (dirección, parking,
-- accesibilidad, políticas…). La lee el backend al empezar cada llamada y se
-- la da al agente como DATOS, nunca como instrucciones.
create table if not exists public.info_local (
  id           bigint generated always as identity primary key,
  restaurante  text not null references public.restaurantes (slug) on update cascade on delete cascade,
  clave        text not null check (clave ~ '^[a-z0-9_]+$'),
  pregunta     text not null,
  respuesta    text not null,
  orden        integer not null default 0,
  created_at   timestamptz not null default now(),
  unique (restaurante, clave)
);

-- ---------------------------------------------------------------------------
-- Clientes y reservas
-- ---------------------------------------------------------------------------
create table if not exists public.clientes (
  id                   bigint generated always as identity primary key,
  restaurante          text not null references public.restaurantes (slug) on update cascade on delete cascade,
  telefono             text not null,
  nombre               text,
  idioma_preferido     text not null default 'es',
  visitas              integer not null default 0,
  lopd_acepta          boolean not null default false,
  alergenos_conocidos  text[] not null default '{}',
  preferencias         text,
  ultima_visita        date,
  created_at           timestamptz not null default now()
);
create index if not exists clientes_restaurante_tel_idx on public.clientes (restaurante, telefono);

create table if not exists public.reservas (
  id                  bigint generated always as identity primary key,
  restaurante         text not null references public.restaurantes (slug) on update cascade on delete cascade,
  -- Código que se le dicta al cliente: RES-123456-789.
  id_reserva          text not null,
  fecha               date not null,
  hora                time not null,
  turno               text,
  personas            smallint not null check (personas > 0),
  nombre              text not null,
  telefono            text not null default '',
  notas               text not null default '',
  status              text not null default 'confirmed'
                      check (status in ('pending', 'confirmed', 'seated', 'completed', 'cancelled')),
  canal               text not null default 'panel',
  origen              text,
  lopd_acepta         boolean not null default false,
  -- Minutos que ocupa la mesa. NULL = hereda restaurantes.duracion_reserva_min.
  duracion_min        smallint check (duracion_min is null or duracion_min between 15 and 480),
  mesa_id             bigint references public.mesas (id) on delete set null,
  -- Segunda mesa cuando el grupo se sienta en dos mesas unidas (solo panel).
  mesa_id_secundaria  bigint references public.mesas (id) on delete set null,
  alergias            text[] not null default '{}',
  external_id         text,
  sentada_at          timestamptz,
  -- Banderas de idempotencia de los avisos (simulados en la demo).
  recordatorio_24h    boolean not null default false,
  recordatorio_1h     boolean not null default false,
  resena_pedida       boolean not null default false,
  created_at          timestamptz not null default now(),
  unique (restaurante, id_reserva)
);
create index if not exists reservas_restaurante_fecha_idx on public.reservas (restaurante, fecha, hora);

-- Traza de altas, cambios y anulaciones.
create table if not exists public.historial_reservas (
  id                bigint generated always as identity primary key,
  restaurante       text references public.restaurantes (slug) on update cascade on delete cascade,
  reserva_id        text not null default '',
  accion            text not null,
  canal             text not null default 'panel',
  datos_anteriores  jsonb,
  datos_nuevos      jsonb,
  created_at        timestamptz not null default now()
);
create index if not exists historial_restaurante_idx on public.historial_reservas (restaurante, created_at desc);

-- Bandeja de «mensajes que se habrían enviado». En la demo no sale ningún
-- WhatsApp ni SMS real: los avisos al cliente y al encargado se escriben aquí
-- (src/services/avisos.js) y el panel los enseña.
create table if not exists public.mensajes_simulados (
  id            bigserial primary key,
  restaurante   text not null references public.restaurantes (slug) on update cascade on delete cascade,
  tipo          text not null check (tipo in (
                  'confirmacion', 'modificacion', 'cancelacion',
                  'recordatorio_24h', 'recordatorio_1h', 'resena', 'aviso_encargado'
                )),
  destinatario  text not null default '',
  cuerpo        text not null,
  datos         jsonb,
  created_at    timestamptz not null default now()
);
create index if not exists mensajes_simulados_restaurante_idx
  on public.mensajes_simulados (restaurante, created_at desc);

-- ---------------------------------------------------------------------------
-- Protección de filas: activada en todo y sin políticas. Solo la clave de
-- servicio (que se salta RLS) accede. En una base de Supabase además se retira
-- cualquier permiso a los roles públicos; en un PostgreSQL local esos roles no
-- existen y el bloque no hace nada.
-- ---------------------------------------------------------------------------
alter table public.restaurantes        enable row level security;
alter table public.usuarios            enable row level security;
alter table public.turnos              enable row level security;
alter table public.plantas             enable row level security;
alter table public.mesas               enable row level security;
alter table public.decoraciones        enable row level security;
alter table public.carta               enable row level security;
alter table public.info_local          enable row level security;
alter table public.clientes            enable row level security;
alter table public.reservas            enable row level security;
alter table public.historial_reservas  enable row level security;
alter table public.mensajes_simulados  enable row level security;

do $$
declare
  rol text;
begin
  foreach rol in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on all tables in schema public from %I', rol);
      execute format('revoke all on all sequences in schema public from %I', rol);
    end if;
  end loop;
end
$$;
