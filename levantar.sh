#!/usr/bin/env bash
# Levanta Mi Parcela en modo desarrollo.
# Uso: ./levantar.sh [--puerto 5173] [--reinstalar] [--build]

set -euo pipefail

PUERTO=5173
REINSTALAR=0
SOLO_BUILD=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --puerto) PUERTO="${2:?Falta el número de puerto}"; shift 2 ;;
    --reinstalar) REINSTALAR=1; shift ;;
    --build) SOLO_BUILD=1; shift ;;
    -h|--help)
      sed -n '2,3p' "$0" | sed 's/^# //'
      exit 0 ;;
    *) echo "Opción desconocida: $1" >&2; exit 1 ;;
  esac
done

cd "$(dirname "$0")"

# 1. Node.js y npm
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Error: Node.js y npm son necesarios. Instálalos desde https://nodejs.org (versión 20.19 o superior)." >&2
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
NODE_MINOR=$(node -p "process.versions.node.split('.')[1]")
if [[ "$NODE_MAJOR" -lt 20 ]] || { [[ "$NODE_MAJOR" -eq 20 ]] && [[ "$NODE_MINOR" -lt 19 ]]; }; then
  echo "Error: Node.js $(node -v) es antiguo. Se requiere 20.19 o superior." >&2
  exit 1
fi

# 2. Dependencias
if [[ "$REINSTALAR" -eq 1 ]] || [[ ! -d node_modules ]]; then
  echo "Instalando dependencias..."
  npm install
else
  echo "Dependencias ya instaladas (usa --reinstalar para forzar)."
fi

# 3. Solo verificación y compilación
if [[ "$SOLO_BUILD" -eq 1 ]]; then
  echo "Verificando tipos y compilando..."
  npm run build
  echo "Build listo en dist/. Para servirlo: npm run preview"
  exit 0
fi

# 4. Puerto ocupado
if lsof -iTCP:"$PUERTO" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Error: el puerto $PUERTO ya está en uso. Usa --puerto <número> u omite el servidor que lo ocupa." >&2
  exit 1
fi

URL="http://localhost:$PUERTO/"
echo "Iniciando Mi Parcela en $URL (Ctrl+C para detener)"

# Abre el navegador cuando el servidor responda.
(
  for _ in $(seq 1 60); do
    if curl -s -o /dev/null "$URL"; then
      open "$URL" 2>/dev/null || true
      exit 0
    fi
    sleep 0.5
  done
) &

exec npm run dev -- --port "$PUERTO" --strictPort
