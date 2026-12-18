# Base de datos de Cira

| Fichero | Qué hace |
|---|---|
| `schema.sql` | Esquema completo. Idempotente: crea lo que falta, no borra nada |
| `seed-demo.sql` | Define y ejecuta `public.demo_reiniciar()`: restaurante ficticio Casa Olmo |
| `seed-pruebas.sql` | Restaurante `pruebas` para `scripts/test-*.js` (cargar después de la demo) |

## En un proyecto de Supabase de demo

SQL Editor → pegar y ejecutar `schema.sql` y después `seed-demo.sql`. Nunca en la base
de producción. Para reiniciar la demo: `POST /rest/v1/rpc/demo_reiniciar` con la clave de
servicio, o `select public.demo_reiniciar();`.

## En local, sin Supabase

PostgreSQL 15+ y [PostgREST](https://github.com/PostgREST/postgrest/releases):

```bash
createdb cira
psql -d cira -f supabase/schema.sql -f supabase/seed-demo.sql -f supabase/seed-pruebas.sql

cat > postgrest.conf <<'CONF'
db-uri = "postgres://postgres@localhost/cira"
db-schemas = "public"
db-anon-role = "postgres"   # solo en local: salta RLS
server-port = 3901
CONF
postgrest postgrest.conf
```

El backend espera la API en `SUPABASE_URL/rest/v1/…`, y PostgREST la sirve en la raíz:
pon delante un proxy que quite `/rest/v1` (unas líneas de Node con `http.request`) y usa
una clave que empiece por `sb_` para que el cliente no mande `Authorization`.
