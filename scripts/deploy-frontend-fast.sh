#!/bin/bash
# =============================================================================
# Deploy rapido del frontend SIN rebuild de imagen Docker.
#
# Como funciona:
#   1. Construye Next.js en un container temporal node:20-alpine, leyendo y
#      escribiendo en ./frontend (bind-mount). Esto produce .next/standalone
#      compatible con musl (mismo runtime que el container final).
#   2. Recrea el container `frontend` usando docker-compose.fast.yml, que
#      bind-monta el .next/standalone construido como /app del container.
#
# Tiempos esperados:
#   - npm ci (solo si package-lock cambio): 30-90s
#   - npm run build: 60-180s (vs 38min del flow viejo)
#   - restart container: ~5s
#
# Uso:
#   bash scripts/deploy-frontend-fast.sh           # build + deploy
#   bash scripts/deploy-frontend-fast.sh --skip-install   # omite npm ci
#
# Si algo sale mal y quieres volver al flow original:
#   docker compose -f docker-compose.prod.yml up -d --build frontend
# =============================================================================

set -Eeuo pipefail
trap 'echo "[deploy-frontend-fast] ERROR linea $LINENO: $BASH_COMMAND" >&2' ERR

cd "$(dirname "$0")/.."

COMPOSE_PROD="docker-compose.prod.yml"
COMPOSE_FAST="docker-compose.fast.yml"
ENV_FILE=".env.production"

if [ ! -f "$COMPOSE_FAST" ]; then
    echo "ERROR: falta $COMPOSE_FAST" >&2
    exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
    echo "ERROR: falta $ENV_FILE" >&2
    exit 1
fi

# Lee NEXT_PUBLIC_PALOMA_OS_URL del .env.production (si existe).
# PALOMA_OS_URL siempre es la URL interna de Docker para que rewrites apunten al backend.
NEXT_PUBLIC_URL=$(grep -E '^NEXT_PUBLIC_PALOMA_OS_URL=' "$ENV_FILE" | cut -d'=' -f2- | tr -d '"' || echo "")

SKIP_INSTALL=0
if [ "${1:-}" = "--skip-install" ]; then
    SKIP_INSTALL=1
fi

echo "============================================="
echo "  Deploy rapido del frontend (sin rebuild)"
echo "============================================="

# ---- Paso 1: build en container temporal Alpine ----
echo ""
echo "[1/3] Construyendo Next.js en container node:20-alpine..."
echo "      (host: $(pwd)/frontend  →  container: /app)"

if [ $SKIP_INSTALL -eq 1 ]; then
    BUILD_CMD="npm run build"
    echo "      (npm ci omitido por --skip-install)"
else
    BUILD_CMD="npm ci --prefer-offline --no-audit --no-fund && npm run build"
fi

docker run --rm \
    -v "$(pwd)/frontend:/app" \
    -w /app \
    -e PALOMA_OS_URL="http://paloma-os:8000" \
    -e NEXT_PUBLIC_PALOMA_OS_URL="$NEXT_PUBLIC_URL" \
    -e NODE_OPTIONS="--max-old-space-size=2048" \
    -e NEXT_TELEMETRY_DISABLED=1 \
    node:20-alpine \
    sh -c "$BUILD_CMD"

# ---- Paso 2: validar que el output existe ----
echo ""
echo "[2/3] Validando build output..."
for required in frontend/.next/standalone/server.js frontend/.next/static frontend/public; do
    if [ ! -e "$required" ]; then
        echo "ERROR: falta $required despues del build" >&2
        exit 1
    fi
    echo "  OK: $required"
done

# ---- Paso 3: recrear el container frontend con bind mounts ----
#
# IMPORTANTE: pasamos --force-recreate. Sin esto, docker compose mantiene
# el container viejo si la config (image, env, mounts) no cambió, pero el
# bind-mount sí tiene archivos NUEVOS de .next/standalone — el servidor
# Next.js de adentro queda con su árbol viejo cacheado en memoria y sirve
# chunks mezclados, causando "client-side exception" al hidratar.
# --force-recreate apaga el container y arranca uno nuevo que sí lee los
# archivos frescos del bind. Downtime real: ~5s.
echo ""
echo "[3/3] Recreando container frontend con bind-mount..."
# --no-deps: NO esperar a las dependencias (depends_on: paloma-os service_healthy).
# En el VPS paloma-os queda "unhealthy" de forma crónica por presión de memoria;
# sin --no-deps, compose recrea el frontend pero se NIEGA a arrancarlo mientras
# paloma-os no esté healthy, dejándolo en estado "Created" -> nginx 502.
# El frontend no necesita que paloma-os esté healthy para servir (le pega por HTTP).
docker compose -f "$COMPOSE_PROD" -f "$COMPOSE_FAST" up -d --no-deps --force-recreate frontend

echo ""
echo "============================================="
echo "  Deploy completado"
echo "============================================="
echo ""
echo "Verificar:"
echo "  docker compose -f $COMPOSE_PROD -f $COMPOSE_FAST ps frontend"
echo "  docker compose -f $COMPOSE_PROD -f $COMPOSE_FAST logs --tail=50 frontend"
echo "  curl -sI http://localhost:3000"
echo ""
