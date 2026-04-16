#!/bin/bash
# =============================================================================
# PalomaOS - Deploy / Redeploy
# Uso: bash scripts/deploy.sh
# =============================================================================
set -Eeuo pipefail
trap 'echo "[deploy.sh] ERROR en linea $LINENO: \"$BASH_COMMAND\"" >&2' ERR

COMPOSE_FILE="docker-compose.prod.yml"
ENV_FILE=".env.production"
NGINX_CONF="nginx/nginx.conf"
NGINX_INITIAL="nginx/nginx-initial.conf"

echo "============================================="
echo "  PalomaOS - Deploy"
echo "============================================="

# ---- Verificar .env.production ----
if [ ! -f "$ENV_FILE" ]; then
    echo ""
    echo "ERROR: No se encontro $ENV_FILE"
    echo "Crea el archivo con tus variables de entorno antes de desplegar."
    echo "Usa .env.production.example como referencia."
    exit 1
fi

# ---- Verificar variables criticas ----
echo ""
echo "[1/4] Verificando variables criticas..."
MISSING=0

check_var() {
    local val
    val=$(grep "^$1=" "$ENV_FILE" 2>/dev/null | cut -d'=' -f2-)
    if [ -z "$val" ]; then
        echo "  FALTA: $1"
        MISSING=1
    else
        echo "  OK: $1"
    fi
}

check_var "OPENAI_API_KEY"
check_var "EVOLUTION_API_KEY"
check_var "NEXTAUTH_SECRET"
check_var "ENCRYPTION_KEY"
check_var "PALOMA_KEY"
check_var "PALOMA_MAIL"

if [ "$MISSING" -eq 1 ]; then
    echo ""
    echo "ADVERTENCIA: Hay variables faltantes. El sistema arrancara pero"
    echo "algunas funciones no estaran disponibles."
    echo ""
    read -p "Continuar de todas formas? (s/n): " -n 1 -r
    echo ""
    if [[ ! $REPLY =~ ^[Ss]$ ]]; then
        exit 1
    fi
fi

# ---- Usar nginx-initial.conf si no hay certificados SSL ----
echo ""
echo "[2/4] Verificando configuracion nginx..."
if [ ! -d "/etc/letsencrypt/live" ] && [ ! -f "$NGINX_CONF.bak" ]; then
    echo "  No hay certificados SSL. Usando nginx-initial.conf (HTTP only)"
    cp "$NGINX_CONF" "$NGINX_CONF.bak"
    cp "$NGINX_INITIAL" "$NGINX_CONF"
    echo "  (Ejecuta 'bash scripts/setup-ssl.sh tudominio.com' despues para activar HTTPS)"
else
    echo "  Configuracion nginx lista."
fi

# ---- Pull de codigo (si es git repo) ----
echo ""
echo "[3/4] Actualizando codigo..."
if [ -d ".git" ]; then
    git pull --ff-only || echo "  (git pull fallo, usando codigo local)"
fi

# ---- Build y deploy ----
echo ""
echo "[4/4] Construyendo y desplegando contenedores..."
docker compose -f "$COMPOSE_FILE" down --remove-orphans 2>/dev/null || true
docker compose -f "$COMPOSE_FILE" up -d --build

echo ""
echo "============================================="
echo "  Deploy iniciado!"
echo "============================================="
echo ""
echo "Logs en tiempo real:"
echo "  docker compose -f $COMPOSE_FILE logs -f"
echo ""
echo "Verificar estado:"
echo "  docker compose -f $COMPOSE_FILE ps"
echo ""
echo "Health check:"
echo "  curl http://localhost:8000/health"
echo "  curl http://localhost:80/health"
echo ""
