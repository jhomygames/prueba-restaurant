#!/usr/bin/env bash
# Prepara, EN LOCAL, el repo público de Cira con un único commit limpio.
#
#   bash scripts/crear-repo-publico.sh [destino] [ref]
#     destino  carpeta nueva (por defecto ../cira-publico)
#     ref      commit o rama de origen (por defecto HEAD)
#
# Qué hace:
#   1. Exporta los ficheros versionados de <ref> con `git archive` (nada sin
#      versionar: ni .env, ni node_modules, ni resultados de pruebas).
#   2. Quita las rutas de scripts/repo-publico.excluir.
#   3. Se para si encuentra algo de scripts/repo-publico.vetar o si gitleaks
#      (si está instalado) detecta un secreto.
#   4. Crea un repo git nuevo con UN solo commit y sin remoto.
#
# Qué NO hace: crear el repo en GitHub ni publicar nada. Eso lo decide y lo hace
# el dueño a mano, con los comandos que imprime al final.
set -euo pipefail

RAIZ="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
DESTINO="${1:-$RAIZ/../cira-publico}"
REF="${2:-HEAD}"
EXCLUIR="$RAIZ/scripts/repo-publico.excluir"
VETAR="$RAIZ/scripts/repo-publico.vetar"

if [ -e "$DESTINO" ]; then
  echo "El destino ya existe: $DESTINO. Bórralo o elige otro." >&2
  exit 1
fi
git -C "$RAIZ" rev-parse --verify "$REF^{commit}" >/dev/null

echo "→ Exportando $REF ($(git -C "$RAIZ" rev-parse --short "$REF"))…"
mkdir -p "$DESTINO"
git -C "$RAIZ" archive --format=tar "$REF" | tar -x -C "$DESTINO"

echo "→ Quitando rutas internas…"
while IFS= read -r ruta; do
  ruta="${ruta%%#*}"; ruta="$(echo "$ruta" | xargs)"
  [ -z "$ruta" ] && continue
  case "$ruta" in /*|*..*) echo "Ruta no válida en $EXCLUIR: $ruta" >&2; exit 1 ;; esac
  rm -rf "${DESTINO:?}/$ruta"
done < "$EXCLUIR"
# Las listas mismas tampoco se publican: describen lo que se quita.
rm -f "$DESTINO/scripts/repo-publico.excluir" "$DESTINO/scripts/repo-publico.vetar"

echo "→ Buscando datos vetados…"
PATRON="$(grep -vE '^\s*(#|$)' "$VETAR" | paste -sd'|' -)"
if grep -RInIiE "$PATRON" "$DESTINO" --exclude-dir=.git --exclude=package-lock.json; then
  echo
  echo "ERROR: hay coincidencias con scripts/repo-publico.vetar (arriba). Corrígelas en el repo" >&2
  echo "privado o añade la ruta a scripts/repo-publico.excluir, y vuelve a empezar." >&2
  rm -rf "$DESTINO"
  exit 1
fi

if command -v gitleaks >/dev/null 2>&1; then
  echo "→ gitleaks…"
  gitleaks dir "$DESTINO" --no-banner --redact || { echo "ERROR: gitleaks ha encontrado algo." >&2; rm -rf "$DESTINO"; exit 1; }
else
  echo "   (gitleaks no está instalado: la CI del repo público lo pasará en el primer push)"
fi

echo "→ Enlaces rotos en el README…"
ROTOS=0
while IFS= read -r enlace; do
  [ -e "$DESTINO/$enlace" ] || { echo "   falta: $enlace"; ROTOS=1; }
done < <(grep -oE '\]\(([^)#:]+)\)' "$DESTINO/README.md" | sed -E 's/^\]\(//; s/\)$//' | sort -u)
[ "$ROTOS" = 0 ] || { echo "ERROR: el README enlaza ficheros que no se publican." >&2; rm -rf "$DESTINO"; exit 1; }

echo "→ Ficheros que citan rutas no publicadas (aviso, no bloquea)…"
CITAS="$(grep -vE '^\s*(#|$)' "$EXCLUIR" | sed -E 's/\s*#.*//; s/[.]/\\./g' | paste -sd'|' -)"
grep -RIlE "$CITAS" "$DESTINO" --exclude-dir=.git --exclude=package-lock.json | sed "s#^$DESTINO/#   #" || echo "   ninguno"

echo "→ Commit único…"
git -C "$DESTINO" init -q -b main
git -C "$DESTINO" add -A
GIT_AUTHOR_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  git -C "$DESTINO" commit -q -m "Cira: recepcionista de voz con IA para restaurantes (demo de portafolio)"

N=$(git -C "$DESTINO" ls-files | wc -l | xargs)
PESO=$(du -sh --exclude=.git "$DESTINO" | cut -f1)
echo
echo "Listo: $DESTINO ($N ficheros, $PESO, 1 commit, sin remoto)."
echo
echo "Revisa el contenido antes de publicar:  cd \"$DESTINO\" && git show --stat | less"
echo
echo "Para publicarlo (solo el dueño, cuando lo decida):"
echo "  1. Crear en GitHub un repo VACÍO (sin README ni licencia), p. ej. cira."
echo "  2. cd \"$DESTINO\""
echo "     git remote add origin git@github.com:<usuario>/cira.git"
echo "     git push -u origin main"
echo "  3. En GitHub: Settings → Code security → activar secret scanning y push protection."
echo "  4. Dejar el repo actual en privado como archivo."
