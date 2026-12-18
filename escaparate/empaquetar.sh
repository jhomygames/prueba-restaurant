#!/usr/bin/env bash
# Empaqueta el panel de Cira para la web del dueño en Firebase Hosting (/cira).
#
#   bash escaparate/empaquetar.sh            # usa app/.env.demo
#
# Deja:
#   escaparate/salida/cira/            -> se copia tal cual a public/cira/ del repo de la web
#   escaparate/salida/cira.tar.gz      -> lo mismo, en un fichero
#   escaparate/salida/firebase.cira.json -> bloque de firebase.json con el hash CSP del script en línea
#
# No despliega nada: `firebase deploy` lo hace el repo de la web del dueño (un sitio = un despliegue).
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
SALIDA="$RAIZ/escaparate/salida"
ENV_DEMO="$RAIZ/app/.env.demo"

if [ ! -f "$ENV_DEMO" ]; then
  echo "Falta app/.env.demo. Cópialo de app/.env.demo.example y rellénalo." >&2
  exit 1
fi
if grep -q '<' "$ENV_DEMO"; then
  echo "app/.env.demo aún tiene valores de ejemplo (<...>). Rellénalos antes de empaquetar." >&2
  exit 1
fi
grep -q '^VITE_BASE=/cira/$' "$ENV_DEMO" || { echo "VITE_BASE debe ser /cira/ en app/.env.demo" >&2; exit 1; }

echo "→ Compilando el panel (modo demo)…"
( cd "$RAIZ/app" && npm ci --no-audit --no-fund >/dev/null 2>&1 || npm install --no-audit --no-fund >/dev/null )
( cd "$RAIZ/app" && npx vite build --mode demo >/dev/null )

rm -rf "$SALIDA" && mkdir -p "$SALIDA/cira"
cp -R "$RAIZ/app/dist/." "$SALIDA/cira/"

echo "→ Comprobando que no viaja nada secreto…"
# Todo lo que hay en el paquete es público. Si aparece algo así, se para.
if grep -RIlE 'sk-ant-|sb_secret_|service_role|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6|VAPI_PRIVATE|ANTHROPIC_API_KEY' "$SALIDA/cira" ; then
  echo "ERROR: el paquete contiene algo que parece un secreto. No lo publiques." >&2
  exit 1
fi

echo "→ Peso del paquete:"
du -sh "$SALIDA/cira" | sed 's/^/   /'
TOTAL_KB=$(du -sk "$SALIDA/cira" | cut -f1)
if [ "$TOTAL_KB" -gt 5120 ]; then
  echo "   Aviso: pesa más de 5 MB. Firebase gratis da 360 MB/día de transferencia." >&2
fi

echo "→ Hash CSP del script en línea (tema claro/oscuro)…"
HASH=$(node -e '
  const fs = require("fs"), crypto = require("crypto");
  const html = fs.readFileSync(process.argv[1], "utf8");
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) { console.log(""); process.exit(0); }
  console.log("sha256-" + crypto.createHash("sha256").update(m[1]).digest("base64"));
' "$SALIDA/cira/index.html")

API_BASE=$(grep '^VITE_API_BASE=' "$ENV_DEMO" | cut -d= -f2-)
VIDEO=$(grep '^VITE_VIDEO_URL=' "$ENV_DEMO" | cut -d= -f2- || true)
node "$RAIZ/escaparate/generar-firebase.mjs" "$API_BASE" "$HASH" "$VIDEO" > "$SALIDA/firebase.cira.json"

tar -czf "$SALIDA/cira.tar.gz" -C "$SALIDA" cira
echo
echo "Listo:"
echo "  1. Copia escaparate/salida/cira/ a public/cira/ del repo de la web."
echo "  2. Mezcla escaparate/salida/firebase.cira.json en su firebase.json (ver escaparate/README.md)."
echo "  3. firebase deploy --only hosting desde el repo de la web."
