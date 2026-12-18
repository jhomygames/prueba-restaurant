#!/usr/bin/env bash
# Prepara una base local igual a la de Supabase para probar el Worker:
# PostgreSQL 16 + PostgREST, con supabase/schema.sql y supabase/seed-demo.sql.
#
#   bash worker/test/base-local.sh          (como root o con sudo)
#
# Necesita: PostgreSQL 16 instalado y el binario de PostgREST en el PATH o en
# POSTGREST=/ruta/postgrest (https://github.com/PostgREST/postgrest/releases).
# Imprime la clave de servicio local para worker/.dev.vars.
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
DIR="${TMPDIR:-/tmp}/cira-db"
SECRETO="secreto-jwt-local-de-postgrest-32-caracteres"
mkdir -p "$DIR"

service postgresql start >/dev/null 2>&1 || true
psql_su() { su postgres -c "psql -q -v ON_ERROR_STOP=1 $*"; }

psql_su "-c 'drop database if exists cira'" && psql_su "-c 'create database cira'"
psql_su "-d cira" <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticator') then create role authenticator login password 'local' noinherit; end if;
end $$;
grant service_role to authenticator; grant anon to authenticator;
SQL
cp "$RAIZ/supabase/schema.sql" "$RAIZ/supabase/seed-demo.sql" "$DIR/"
psql_su "-d cira -f $DIR/schema.sql" && psql_su "-d cira -f $DIR/seed-demo.sql" >/dev/null
psql_su "-d cira -c 'grant usage on schema public to service_role; grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role;'"

cat > "$DIR/postgrest.conf" <<CONF
db-uri = "postgres://authenticator:local@127.0.0.1:5432/cira"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRETO"
server-port = 54321
CONF
(nohup "${POSTGREST:-postgrest}" "$DIR/postgrest.conf" > "$DIR/postgrest.log" 2>&1 &)

CLAVE=$(node -e '
const c=require("crypto");const b=(o)=>Buffer.from(JSON.stringify(o)).toString("base64url");
const d=b({alg:"HS256",typ:"JWT"})+"."+b({role:"service_role",exp:4102444800});
console.log(d+"."+c.createHmac("sha256",process.argv[1]).update(d).digest("base64url"))' "$SECRETO")
echo "PostgREST en :54321. Clave de servicio local para .dev.vars:"
echo "SUPABASE_SERVICE_KEY=$CLAVE"
