#!/bin/bash
# =============================================================================
# PalomaOS - Setup completo para DigitalOcean (Ubuntu 22.04+)
# Ejecutar como root o con sudo: sudo bash scripts/setup-server.sh
# =============================================================================
set -Eeuo pipefail
trap 'echo "[setup-server.sh] ERROR en linea $LINENO: \"$BASH_COMMAND\"" >&2' ERR

echo "============================================="
echo "  PalomaOS - Setup del servidor"
echo "============================================="

# ---- 1. Actualizar sistema ----
echo ""
echo "[1/5] Actualizando sistema..."
apt update && apt upgrade -y

# ---- 2. Instalar Docker ----
echo ""
echo "[2/5] Instalando Docker..."
if command -v docker &> /dev/null; then
    echo "  Docker ya instalado: $(docker --version)"
else
    curl -fsSL https://get.docker.com | sh
    echo "  Docker instalado: $(docker --version)"
fi

# Instalar Docker Compose plugin
apt install -y docker-compose-plugin
echo "  Docker Compose: $(docker compose version)"

# Agregar usuario actual al grupo docker
if [ -n "$SUDO_USER" ]; then
    usermod -aG docker "$SUDO_USER"
    echo "  Usuario '$SUDO_USER' agregado al grupo docker"
fi

# ---- 3. Configurar firewall (UFW) ----
echo ""
echo "[3/5] Configurando firewall..."
apt install -y ufw
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp    # SSH
ufw allow 80/tcp    # HTTP
ufw allow 443/tcp   # HTTPS
ufw --force enable
echo "  Firewall activo (SSH + HTTP + HTTPS)"

# ---- 4. Configurar swap (2GB) para estabilidad ----
echo ""
echo "[4/5] Configurando swap de 2GB..."
if [ ! -f /swapfile ]; then
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
    # Optimizar swap para servidores
    sysctl vm.swappiness=10
    echo 'vm.swappiness=10' >> /etc/sysctl.conf
    echo "  Swap de 2GB creado"
else
    echo "  Swap ya existe"
fi

# ---- 5. Instalar utilidades ----
echo ""
echo "[5/5] Instalando utilidades..."
apt install -y git htop curl wget nano

echo ""
echo "============================================="
echo "  Setup completo!"
echo "============================================="
echo ""
echo "SIGUIENTES PASOS:"
echo "  1. Cierra sesion y reconecta (para grupo docker):"
echo "     exit && ssh ..."
echo ""
echo "  2. Clona tu repositorio:"
echo "     git clone https://github.com/Orjuelosky8/PalomaPresidentialAdministrativeComplete.git"
echo "     cd PalomaPresidentialAdministrativeComplete"
echo ""
echo "  3. Crea .env.production con tus variables"
echo ""
echo "  4. Ejecuta el deploy:"
echo "     bash scripts/deploy.sh"
echo ""
