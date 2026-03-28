#!/bin/bash
# ==============================================================================
# PlataformaPolitica - Inicializacion SSL con Let's Encrypt
# Uso: bash scripts/ssl-init.sh tu-dominio.com tu@email.com
# ==============================================================================
set -euo pipefail

DOMAIN="${1:?Uso: bash scripts/ssl-init.sh DOMINIO EMAIL}"
EMAIL="${2:?Uso: bash scripts/ssl-init.sh DOMINIO EMAIL}"
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE="docker compose -f $PROJECT_DIR/docker-compose.prod.yml"

echo "========================================="
echo " SSL Init para: $DOMAIN"
echo "========================================="

# 1. Crear directorio temporal para ACME challenge
echo "[1/4] Preparando directorios..."
docker volume create certbot_www 2>/dev/null || true
docker volume create certbot_conf 2>/dev/null || true

# 2. Crear config temporal de Nginx (solo HTTP para ACME)
echo "[2/4] Levantando Nginx temporal (HTTP only)..."
TEMP_CONF=$(mktemp)
cat > "$TEMP_CONF" <<NGINX_EOF
events { worker_connections 1024; }
http {
    server {
        listen 80;
        server_name $DOMAIN;
        location /.well-known/acme-challenge/ { root /var/www/certbot; }
        location / { return 200 'Esperando certificado SSL...'; }
    }
}
NGINX_EOF

# Levantar Nginx temporal
docker run -d --name nginx-temp \
    -p 80:80 \
    -v "$TEMP_CONF":/etc/nginx/nginx.conf:ro \
    -v certbot_www:/var/www/certbot \
    nginx:alpine

# 3. Obtener certificado
echo "[3/4] Obteniendo certificado SSL..."
docker run --rm \
    -v certbot_conf:/etc/letsencrypt \
    -v certbot_www:/var/www/certbot \
    certbot/certbot certonly \
        --webroot -w /var/www/certbot \
        -d "$DOMAIN" \
        --email "$EMAIL" \
        --agree-tos \
        --non-interactive

# 4. Limpiar y crear symlink para Nginx
echo "[4/4] Configurando certificado..."
docker stop nginx-temp && docker rm nginx-temp
rm -f "$TEMP_CONF"

# Crear symlink 'default' para que nginx.conf no necesite el nombre del dominio
docker run --rm -v certbot_conf:/etc/letsencrypt alpine \
    sh -c "ln -sfn /etc/letsencrypt/live/$DOMAIN /etc/letsencrypt/live/default"

echo ""
echo "========================================="
echo " SSL configurado exitosamente!"
echo "========================================="
echo ""
echo "Certificado instalado para: $DOMAIN"
echo "Ahora puedes iniciar todo el stack:"
echo "  docker compose -f docker-compose.prod.yml up -d"
echo ""
echo "Renovacion automatica: el servicio 'certbot' en docker-compose"
echo "renueva cada 12 horas automaticamente."
echo ""
