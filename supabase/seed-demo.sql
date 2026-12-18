-- =============================================================================
-- Cira · datos de demostración: «Bomakafe» (restaurante FICTICIO)
--
-- Todo lo de aquí es inventado: el restaurante, la dirección, la carta, los
-- clientes y las reservas. No contiene ningún dato de ninguna persona ni de
-- ningún restaurante real. Los teléfonos son de relleno y nunca se les escribe:
-- en la demo los avisos van a la tabla `mensajes_simulados`.
--
-- Define public.demo_reiniciar(), que borra y vuelve a sembrar SOLO el
-- restaurante `bomakafe`, y la ejecuta al final. El backend de demo la llama
-- cada noche por RPC (POST /rest/v1/rpc/demo_reiniciar con la clave de
-- servicio) para que la demo amanezca limpia.
--
-- Las fechas de las reservas son relativas al día en que se ejecuta, en la
-- zona del restaurante, y caen siempre dentro del horario (lunes cerrado;
-- domingo sin cena).
--
-- Requiere haber cargado antes supabase/schema.sql.
--
-- Usuario del panel de la demo: demo@cira.example / cira-demo
-- (solo existe en la base de demostración, que no guarda nada real).
-- =============================================================================

create or replace function public.demo_reiniciar()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r        constant text := 'bomakafe';
  zona     constant text := 'Europe/Madrid';
  hoy      date := (now() at time zone zona)::date;
  dias     date[] := '{}';   -- próximos días con comida (sin lunes), hoy incluido
  noches   date[] := '{}';   -- próximos días con cena (sin lunes ni domingo), hoy incluido
  d        date;
  sala     bigint;
  terraza  bigint;
begin
  -- 1. Borrado, de hijos a padres. Solo el restaurante de demo.
  delete from mensajes_simulados where restaurante = r;
  delete from historial_reservas where restaurante = r;
  delete from reservas           where restaurante = r;
  delete from clientes           where restaurante = r;
  delete from carta              where restaurante = r;
  delete from info_local         where restaurante = r;
  delete from turnos             where restaurante = r;
  delete from decoraciones       where restaurante = r;
  delete from mesas              where restaurante = r;
  delete from plantas            where restaurante = r;
  delete from usuarios           where restaurante = r;

  -- 2. El restaurante. Se actualiza en vez de borrarse para que su id no cambie.
  insert into restaurantes (slug, nombre, activo, zona_horaria, prefijo_telefono,
                            duracion_reserva_min, direccion, telefono_publico, email)
  values (r, 'Bomakafe', true, zona, '+34', 120,
          'Calle de los Almendros, 14, Madrid', null, 'hola@bomakafe.example')
  on conflict (slug) do update set
    nombre = excluded.nombre, activo = true, zona_horaria = excluded.zona_horaria,
    prefijo_telefono = excluded.prefijo_telefono,
    duracion_reserva_min = excluded.duracion_reserva_min,
    direccion = excluded.direccion, telefono_publico = null, email = excluded.email,
    vapi_api_key_enc = null, staff_whatsapp = null, google_review_url = null;

  -- 3. Acceso al panel (bcrypt de «cira-demo»).
  insert into usuarios (email, password_hash, nombre_staff, rol, activo, restaurante)
  values ('demo@cira.example', '$2b$10$K3bRE5eP0TKpzrQ.Jq/naeEeGFFiPQ9HJOLNAZm6kjVA3X49H5iUy',
          'Equipo de Bomakafe', 'owner', true, r)
  on conflict (email) do update set
    password_hash = excluded.password_hash, activo = true, restaurante = r;

  -- 4. Horario: lunes cerrado. Comida de martes a domingo; cena de martes a
  --    sábado. hora_fin = última hora a la que se admite una reserva.
  insert into turnos (restaurante, nombre, hora_inicio, hora_fin, dias, activo) values
    (r, 'comida', '13:00', '15:30', '{2,3,4,5,6,7}', true),
    (r, 'cena',   '20:00', '22:30', '{2,3,4,5,6}',   true);

  -- 5. Plano: una planta con sala, barra y terraza.
  insert into plantas (restaurante, nombre, orden) values (r, 'Planta baja', 0)
    returning id into sala;
  terraza := sala;  -- misma planta; la terraza es una zona, no otra planta

  insert into mesas (restaurante, nombre, capacidad, zona, estado, pos_x, pos_y, forma, rotacion, planta_id) values
    (r, 'Mesa 1',    2, 'Sala',    'Libre', 14, 18, 'circle',    0, sala),
    (r, 'Mesa 2',    2, 'Sala',    'Libre', 28, 18, 'circle',    0, sala),
    (r, 'Mesa 3',    4, 'Sala',    'Libre', 44, 18, 'square',    0, sala),
    (r, 'Mesa 4',    4, 'Sala',    'Libre', 60, 18, 'square',    0, sala),
    (r, 'Mesa 5',    4, 'Sala',    'Libre', 14, 42, 'square',    0, sala),
    (r, 'Mesa 6',    6, 'Sala',    'Libre', 34, 42, 'rectangle', 0, sala),
    (r, 'Mesa 7',    8, 'Sala',    'Libre', 58, 42, 'rectangle', 0, sala),
    (r, 'Barra 1',   1, 'Barra',   'Libre', 86, 16, 'bar',       0, sala),
    (r, 'Barra 2',   1, 'Barra',   'Libre', 86, 26, 'bar',       0, sala),
    (r, 'Barra 3',   1, 'Barra',   'Libre', 86, 36, 'bar',       0, sala),
    (r, 'Barra 4',   1, 'Barra',   'Libre', 86, 46, 'bar',       0, sala),
    (r, 'Terraza 1', 2, 'Terraza', 'Libre', 14, 80, 'circle',    0, terraza),
    (r, 'Terraza 2', 2, 'Terraza', 'Libre', 30, 80, 'circle',    0, terraza),
    (r, 'Terraza 3', 4, 'Terraza', 'Libre', 48, 80, 'square',    0, terraza),
    (r, 'Terraza 4', 6, 'Terraza', 'Libre', 68, 80, 'rectangle', 0, terraza);

  insert into decoraciones (restaurante, nombre, tipo, pos_x, pos_y, ancho, alto, rotacion, modelo_planta, planta_id) values
    (r, 'Fachada',              'wall',        50,  4, 900,  10, 0, null,      sala),
    (r, 'Cristalera a terraza', 'wall',        40, 64, 640,   8, 0, null,      sala),
    (r, 'Mostrador',            'bar_counter', 80, 31,  24, 190, 0, null,      sala),
    (r, 'Aparador',             'furniture',   74, 58,  90,  34, 0, null,      sala),
    (r, 'Olivo',                'plant',        5, 58,  44,  44, 0, 'radial',  sala),
    (r, 'Helecho',              'plant',       94, 58,  40,  40, 0, 'fern',    sala),
    (r, 'Jardinera terraza',    'plant',       86, 80,  48,  48, 0, 'flowery', terraza);

  -- 6. Carta. Recetas inventadas para la demo y alérgenos asignados según
  --    esas recetas; cubre los 14 alérgenos oficiales.
  insert into carta (restaurante, categoria, nombre, descripcion, precio, alergenos, destacado, disponible, orden) values
    -- Para compartir
    (r, 'Para compartir', 'Pan de masa madre', 'Pan de trigo de masa madre con aceite de oliva virgen extra.', 3.50, '{Gluten}', false, true, 10),
    (r, 'Para compartir', 'Altramuces aliñados', 'Altramuces con comino, ajo y pimentón.', 3.00, '{Altramuces}', false, true, 11),
    (r, 'Para compartir', 'Croquetas de jamón ibérico', 'Seis croquetas cremosas de bechamel, rebozadas en huevo y pan rallado.', 9.50, '{Gluten,Lácteos,Huevos}', true, true, 12),
    (r, 'Para compartir', 'Hummus con crudités', 'Crema de garbanzo con tahini de sésamo, zanahoria, pepino y apio en bastones.', 8.00, '{Sésamo,Apio}', false, true, 13),
    (r, 'Para compartir', 'Burrata con pesto de almendra', 'Burrata fresca con pesto de albahaca, almendra y queso curado.', 13.00, '{Lácteos,"Frutos de cáscara"}', false, true, 14),
    (r, 'Para compartir', 'Calamares a la andaluza', 'Calamar enharinado y frito, con alioli de la casa (lleva huevo).', 11.50, '{Moluscos,Gluten,Huevos}', false, true, 15),
    (r, 'Para compartir', 'Mejillones al vapor', 'Mejillones al vapor con laurel y limón.', 10.00, '{Moluscos}', false, false, 16),
    (r, 'Para compartir', 'Tortilla de patata', 'Tortilla jugosa de patata y cebolla.', 8.50, '{Huevos}', false, true, 17),
    -- Entrantes
    (r, 'Entrantes', 'Gazpacho andaluz', 'Tomate, pimiento, pepino, pan y vinagre de Jerez.', 6.50, '{Gluten,Sulfitos}', false, true, 20),
    (r, 'Entrantes', 'Ensalada de tomate y bonito', 'Tomate de temporada, cebolla morada y ventresca de bonito en aceite.', 12.50, '{Pescado}', false, true, 21),
    -- Principales
    (r, 'Principales', 'Arroz meloso de verduras', 'Arroz con verduras de temporada y caldo vegetal con apio. Vegano.', 16.00, '{Apio}', false, true, 30),
    (r, 'Principales', 'Arroz negro con sepia', 'Arroz en tinta con sepia, fumet de pescado y gambas, y alioli (lleva huevo).', 18.50, '{Moluscos,Crustáceos,Pescado,Huevos}', true, true, 31),
    (r, 'Principales', 'Lubina a la brasa', 'Lubina con verduras asadas y aceite de hierbas.', 21.00, '{Pescado}', false, true, 32),
    (r, 'Principales', 'Bacalao confitado con pisto', 'Lomo de bacalao confitado sobre pisto de verduras.', 19.50, '{Pescado}', false, true, 33),
    (r, 'Principales', 'Pollo de corral al limón', 'Pollo asado al limón y tomillo con patatas panaderas.', 15.50, '{}', false, true, 34),
    (r, 'Principales', 'Presa ibérica con mostaza antigua', 'Presa a la brasa con salsa de mostaza antigua y vino blanco.', 20.00, '{Mostaza,Sulfitos}', false, true, 35),
    (r, 'Principales', 'Hamburguesa Bomakafe', 'Ternera, queso curado y salsa de mostaza en pan brioche con sésamo.', 14.50, '{Gluten,Lácteos,Huevos,Sésamo,Mostaza}', false, true, 36),
    (r, 'Principales', 'Lasaña de berenjena', 'Capas de berenjena asada con ricotta y tomate, sin pasta. Vegetariana.', 14.00, '{Lácteos}', false, true, 37),
    (r, 'Principales', 'Curry de garbanzos', 'Garbanzos y espinacas con leche de coco y anacardos. Vegano.', 13.50, '{"Frutos de cáscara"}', false, true, 38),
    (r, 'Principales', 'Tallarines con tofu y cacahuete', 'Tallarines de trigo salteados con tofu, verduras, salsa de soja, cacahuete y aceite de sésamo. Vegano.', 13.50, '{Gluten,Soja,Cacahuetes,Sésamo}', false, true, 39),
    -- Menú infantil
    (r, 'Menú infantil', 'Macarrones con tomate', 'Pasta de trigo con salsa de tomate casera.', 7.50, '{Gluten}', false, true, 50),
    (r, 'Menú infantil', 'Escalope de pollo con patatas', 'Pechuga empanada con huevo y pan rallado, con patatas fritas.', 8.50, '{Gluten,Huevos}', false, true, 51),
    -- Postres
    (r, 'Postres', 'Tarta de queso al horno', 'Tarta de queso cremosa con base de galleta.', 6.50, '{Lácteos,Huevos,Gluten}', true, true, 60),
    (r, 'Postres', 'Coulant de chocolate', 'Bizcocho de chocolate con centro fundido y helado de vainilla.', 7.00, '{Gluten,Huevos,Lácteos,Soja}', false, true, 61),
    (r, 'Postres', 'Torrija con helado de turrón', 'Torrija caramelizada con helado de turrón de almendra.', 6.50, '{Gluten,Lácteos,Huevos,"Frutos de cáscara"}', false, true, 62),
    (r, 'Postres', 'Sorbete de limón al cava', 'Sorbete de limón con un toque de cava.', 5.00, '{Sulfitos}', false, true, 63),
    (r, 'Postres', 'Fruta de temporada', 'Fruta fresca cortada.', 4.50, '{}', false, true, 64),
    -- Bebidas
    (r, 'Bebidas', 'Agua mineral', 'Botella de 50 cl, natural o con gas.', 2.50, '{}', false, true, 70),
    (r, 'Bebidas', 'Refresco', 'Cola, naranja o limón.', 2.80, '{}', false, true, 71),
    (r, 'Bebidas', 'Caña de cerveza', 'Cerveza de barril.', 2.80, '{Gluten}', false, true, 72),
    (r, 'Bebidas', 'Copa de vino tinto', 'Tinto crianza de la casa.', 4.00, '{Sulfitos}', false, true, 73),
    (r, 'Bebidas', 'Café solo', 'Café de especialidad.', 1.80, '{}', false, true, 74),
    (r, 'Bebidas', 'Café con leche', 'Con leche de vaca; también con bebida de avena si se pide.', 2.00, '{Lácteos}', false, true, 75);

  -- 7. Información práctica del local.
  insert into info_local (restaurante, clave, pregunta, respuesta, orden) values
    (r, 'direccion', '¿Dónde está el restaurante?', 'En la calle de los Almendros, 14, en Madrid. Es una dirección de demostración: Bomakafe es un restaurante ficticio.', 10),
    (r, 'como_llegar', '¿Cómo se llega?', 'A cinco minutos andando de la parada de metro y de autobús más cercanas. El local está a pie de calle.', 20),
    (r, 'parking', '¿Hay aparcamiento?', 'No tenemos aparcamiento propio. Hay un aparcamiento público a unos doscientos metros.', 30),
    (r, 'accesibilidad', '¿Es accesible en silla de ruedas?', 'Sí. La entrada no tiene escalones, toda la sala está en planta baja y hay un baño adaptado.', 40),
    (r, 'terraza', '¿Tenéis terraza?', 'Sí, abierta todo el año y con estufas en invierno. Las mesas de terraza se piden al reservar y dependen del tiempo: si llueve, os sentamos dentro.', 50),
    (r, 'mascotas', '¿Se admiten mascotas?', 'Los perros son bienvenidos en la terraza. Dentro de la sala solo se admiten perros de asistencia.', 60),
    (r, 'ninos', '¿Hay opciones para niños?', 'Sí, hay menú infantil y tronas. Si necesitáis trona, decidlo al reservar.', 70),
    (r, 'alergias', '¿Cómo gestionáis las alergias?', 'La carta indica los catorce alérgenos de cada plato. La cocina es compartida, así que no podemos garantizar la ausencia total de trazas. Ante una alergia grave, confirmadlo siempre con el personal de sala al llegar.', 80),
    (r, 'dietas', '¿Hay opciones veganas, vegetarianas o sin gluten?', 'Sí. Hay platos veganos y vegetarianos indicados en la carta, y varios platos sin gluten. La cocina es compartida, así que para celiaquía conviene avisar al reservar.', 90),
    (r, 'duracion_mesa', '¿Cuánto tiempo tenemos la mesa?', 'La mesa se reserva para unas dos horas.', 100),
    (r, 'retraso', '¿Cuánto esperáis si llegamos tarde?', 'Guardamos la mesa quince minutos. Si vais a llegar más tarde, avisad y lo intentamos mantener.', 110),
    (r, 'cancelacion', '¿Cómo cambio o anulo una reserva?', 'Se puede cambiar o anular sin coste hasta dos horas antes, con el código de la reserva.', 120),
    (r, 'grupos', '¿Aceptáis grupos grandes?', 'Hasta nueve personas se reserva normalmente. Los grupos de diez o más los organiza directamente el equipo, con menú cerrado.', 130),
    (r, 'celebraciones', '¿Puedo traer una tarta o celebrar un cumpleaños?', 'Sí. Podéis traer vuestra tarta avisando al reservar; no cobramos por servirla y ponemos velas.', 140),
    (r, 'pago', '¿Qué formas de pago aceptáis?', 'Tarjeta, pago con el móvil y efectivo. Se puede pagar por separado.', 150),
    (r, 'precio_medio', '¿Cuál es el precio medio?', 'Entre treinta y cuarenta euros por persona, con bebida.', 160),
    (r, 'wifi', '¿Hay wifi?', 'Sí, wifi gratuito para clientes.', 170),
    (r, 'vestimenta', '¿Hay código de vestimenta?', 'No, ven como estés cómodo.', 180),
    (r, 'canales', '¿Cómo se reserva?', 'Con Cira, por la llamada o el chat de esta web. No hay teléfono público: Bomakafe es un restaurante de demostración.', 190);

  -- 8. Clientes de relleno (teléfonos inventados; nunca se les escribe).
  insert into clientes (restaurante, telefono, nombre, visitas, lopd_acepta, alergenos_conocidos, preferencias, ultima_visita) values
    (r, '+34600000101', 'Lucía Prado',   4, true, '{"Frutos de cáscara"}', 'Prefiere terraza.', hoy - 20),
    (r, '+34600000102', 'Daniel Ortega', 2, true, '{}',                    'Suele venir con un carrito de bebé.', hoy - 45),
    (r, '+34600000103', 'Marta Ibáñez',  1, true, '{Gluten}',              'Celíaca.', hoy - 9),
    (r, '+34600000104', 'Jorge Salas',   6, true, '{}',                    'Mesa tranquila, al fondo.', hoy - 3);

  -- 9. Reservas de muestra en los próximos días de apertura.
  d := hoy;
  while coalesce(array_length(dias, 1), 0) < 4 or coalesce(array_length(noches, 1), 0) < 4 loop
    if extract(isodow from d) <> 1 then dias := dias || d; end if;
    if extract(isodow from d) not in (1, 7) then noches := noches || d; end if;
    d := d + 1;
  end loop;

  insert into reservas (restaurante, id_reserva, fecha, hora, turno, personas, nombre, telefono, notas,
                        status, canal, origen, lopd_acepta, mesa_id, alergias) values
    (r, 'RES-100001-001', dias[1], '13:30', 'comida', 2, 'Lucía Prado', '+34600000101', 'Alergia a frutos de cáscara.',
        'confirmed', 'voz', 'voz', true, (select id from mesas where restaurante = r and nombre = 'Terraza 1'), '{"Frutos de cáscara"}'),
    (r, 'RES-100002-002', dias[1], '14:00', 'comida', 4, 'Jorge Salas', '+34600000104', '',
        'confirmed', 'panel', 'panel', true, (select id from mesas where restaurante = r and nombre = 'Mesa 3'), '{}'),
    (r, 'RES-100003-003', noches[1], '21:00', 'cena', 6, 'Familia Ortega', '+34600000102', 'Necesitan trona.',
        'confirmed', 'chat', 'chat', true, (select id from mesas where restaurante = r and nombre = 'Mesa 6'), '{}'),
    (r, 'RES-100004-004', dias[2], '13:30', 'comida', 2, 'Marta Ibáñez', '+34600000103', 'Celíaca.',
        'confirmed', 'voz', 'voz', true, (select id from mesas where restaurante = r and nombre = 'Mesa 1'), '{Gluten}'),
    (r, 'RES-100005-005', noches[2], '21:30', 'cena', 8, 'Cumpleaños de Irene', '+34600000105', 'Traen tarta.',
        'confirmed', 'panel', 'panel', true, (select id from mesas where restaurante = r and nombre = 'Mesa 7'), '{}'),
    (r, 'RES-100006-006', dias[3], '14:30', 'comida', 3, 'Andrés Vidal', '+34600000106', '',
        'confirmed', 'chat', 'chat', true, (select id from mesas where restaurante = r and nombre = 'Mesa 4'), '{}'),
    (r, 'RES-100007-007', noches[3], '20:30', 'cena', 2, 'Sara Medina', '+34600000107', '',
        'cancelled', 'voz', 'voz', true, (select id from mesas where restaurante = r and nombre = 'Mesa 2'), '{}'),
    (r, 'RES-100008-008', noches[4], '20:00', 'cena', 4, 'Pablo Ruiz', '+34600000108', 'Uno vegano.',
        'confirmed', 'voz', 'voz', true, (select id from mesas where restaurante = r and nombre = 'Terraza 3'), '{}');

  -- 10. Dos mensajes de ejemplo en la bandeja, para que no amanezca vacía.
  insert into mensajes_simulados (restaurante, tipo, destinatario, cuerpo, datos) values
    (r, 'confirmacion', '+34600000101',
        'Hola Lucía, tu reserva en Bomakafe está confirmada: 2 personas a las 13:30. Código RES-100001-001.',
        jsonb_build_object('reserva', 'RES-100001-001')),
    (r, 'cancelacion', '+34600000107',
        'Hola Sara, hemos anulado tu reserva en Bomakafe. Esperamos verte pronto.',
        jsonb_build_object('reserva', 'RES-100007-007'));

  return jsonb_build_object(
    'restaurante', r,
    'reiniciado_en', now(),
    'mesas', (select count(*) from mesas where restaurante = r),
    'platos', (select count(*) from carta where restaurante = r),
    'reservas', (select count(*) from reservas where restaurante = r)
  );
end;
$$;

-- Solo la clave de servicio puede reiniciar la demo. En PostgreSQL las
-- funciones nacen ejecutables por PUBLIC: hay que retirarlo expresamente.
revoke all on function public.demo_reiniciar() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.demo_reiniciar() to service_role;
  end if;
  -- Supabase da EXECUTE a anon y authenticated en cada función nueva por
  -- privilegios por defecto: sin esto, cualquiera reiniciaría la demo por RPC.
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.demo_reiniciar() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.demo_reiniciar() from authenticated;
  end if;
end
$$;

select public.demo_reiniciar();
