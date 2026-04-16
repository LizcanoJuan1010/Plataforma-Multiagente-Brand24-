#!/bin/bash
# =============================================================================
# PalomaOS - Configurar SSL con Let's Encrypt
# Uso: bash scripts/setup-ssl.sh tudominio.com
# =============================================================================
set -Eeuo pipefail
trap 'echo "[setup-ssl.sh] ERROR en linea $LINENO: \"$BASH_COMMAND\"" >&2' ERR

DOMAIN="${1:-}"

if [ -z "$DOMAIN" ]; then
    echo "Uso: bash scripts/setup-ssl.sh tudominio.com"
    echo "Ejemplo: bash scripts/setup-ssl.sh pipe-ia.com"
    exit 1
fi

echo "============================================="
echo "  PalomaOS - Setup SSL para $DOMAIN"
echo "============================================="

# ---- 1. Verificar que nginx esta corriendo ----
echo ""
echo "[1/4] Verificando que nginx esta corriendo..."
if ! docker compose -f docker-compose.prod.yml ps nginx | grep -q "running"; then
    echo "ERROR: nginx no esta corriendo. Ejecuta 'bash scripts/deploy.sh' primero."
    exit 1
fi
echo "  OK"

# ---- 2. Obtener certificado ----
echo ""
echo "[2/4] Obteniendo certificado SSL para $DOMAIN..."
docker compose -f docker-compose.prod.yml run --rm certbot \
    certonly --webroot \
    --webroot-path /var/www/certbot \
    -d "$DOMAIN" \
    --email admin@$DOMAIN \
    --agree-tos \
    --no-eff-email

# ---- 3. Actualizar nginx.conf con el dominio ----
echo ""
echo "[3/4] Actualizando nginx.conf..."
if [ -f "nginx/nginx.conf.bak" ]; then
    cp "nginx/nginx.conf.bak" "nginx/nginx.conf"
fi
sed -i "s|/etc/letsencrypt/live/default/|/etc/letsencrypt/live/$DOMAIN/|g" nginx/nginx.conf
sed -i "s|server_name _;|server_name $DOMAIN;|g" nginx/nginx.conf
echo "  nginx.conf actualizado con dominio: $DOMAIN"

# ---- 4. Recargar nginx ----
echo ""
echo "[4/4] Recargando nginx..."
docker compose -f docker-compose.prod.yml exec nginx nginx -s reload

echo ""
echo "============================================="
echo "  SSL configurado!"
echo "============================================="
echo ""
echo "Tu sitio esta disponible en:"
echo "  https://$DOMAIN"
echo ""
echo "El certificado se renueva automaticamente cada 90 dias."
echo ""
