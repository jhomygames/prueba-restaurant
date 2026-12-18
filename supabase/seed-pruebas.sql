-- =============================================================================
-- Cira · restaurante de PRUEBAS (`pruebas`), solo para los scripts de test.
--
-- Los scripts scripts/test-*.js escriben reservas con fecha 2099 y se limpian
-- solos. Para no ensuciar la demo ni depender de su horario, trabajan contra
-- este restaurante aparte, con un horario amplio y fijo: comida 13:00-16:30 y
-- cena 20:00-23:30 todos los días (hora_fin = última hora admitida).
--
-- Copia el plano de `casa-olmo`, así que hay que cargar antes
-- supabase/schema.sql y supabase/seed-demo.sql. No cargar en la base pública
-- de la demo si no se van a correr pruebas allí.
--
-- Usuario: pruebas@cira.example / cira-demo  (TEST_EMAIL / TEST_PASSWORD)
-- =============================================================================

delete from reservas           where restaurante = 'pruebas';
delete from historial_reservas where restaurante = 'pruebas';
delete from mensajes_simulados where restaurante = 'pruebas';
delete from clientes           where restaurante = 'pruebas';
delete from turnos             where restaurante = 'pruebas';
delete from mesas              where restaurante = 'pruebas';
delete from carta              where restaurante = 'pruebas';
delete from usuarios           where restaurante = 'pruebas';

insert into restaurantes (slug, nombre, activo, zona_horaria, duracion_reserva_min)
values ('pruebas', 'Restaurante de pruebas', true, 'Europe/Madrid', 120)
on conflict (slug) do update set nombre = excluded.nombre, activo = true, duracion_reserva_min = 120;

insert into usuarios (email, password_hash, nombre_staff, rol, activo, restaurante)
values ('pruebas@cira.example', '$2b$10$K3bRE5eP0TKpzrQ.Jq/naeEeGFFiPQ9HJOLNAZm6kjVA3X49H5iUy',
        'Pruebas', 'owner', true, 'pruebas')
on conflict (email) do update set password_hash = excluded.password_hash, activo = true, restaurante = 'pruebas';

insert into turnos (restaurante, nombre, hora_inicio, hora_fin, dias, activo) values
  ('pruebas', 'comida', '13:00', '16:30', '{1,2,3,4,5,6,7}', true),
  ('pruebas', 'cena',   '20:00', '23:30', '{1,2,3,4,5,6,7}', true);

insert into mesas (restaurante, nombre, capacidad, zona, estado, pos_x, pos_y, forma, rotacion)
select 'pruebas', nombre, capacidad, zona, 'Libre', pos_x, pos_y, forma, rotacion
from mesas where restaurante = 'casa-olmo';

insert into carta (restaurante, categoria, nombre, descripcion, precio, alergenos, destacado, disponible, orden)
select 'pruebas', categoria, nombre, descripcion, precio, alergenos, destacado, disponible, orden
from carta where restaurante = 'casa-olmo';
