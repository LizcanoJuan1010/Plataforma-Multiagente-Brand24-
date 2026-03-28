#!/bin/bash
# ==============================================================================
# PlataformaPolitica - Setup de VM Oracle Cloud Free Tier (ARM Ampere A1)
# Ejecutar como: sudo bash scripts/setup-oracle-vm.sh
# ==============================================================================
set -euo pipefail

echo "========================================="
echo " PlataformaPolitica - Setup Oracle Cloud"
echo "========================================="

# 1. Actualizar sistema
echo "[1/6] Actualizando sistema..."
apt update && apt upgrade -y

# 2. Instalar Docker + Compose
echo "[2/6] Instalando Docker..."
if ! command -v docker &> /dev/null; then
    curl -fsSL https://get.docker.com | sh
    systemctl enable docker
    systemctl start docker
    # Agregar usuario actual al grupo docker
    usermod -aG docker ${SUDO_USER:-ubuntu}
    echo "Docker instalado. El usuario ${SUDO_USER:-ubuntu} fue agregado al grupo docker."
else
    echo "Docker ya esta instalado."
fi

# Verificar Docker Compose
docker compose version || {
    echo "ERROR: Docker Compose plugin no encontrado. Instalando..."
    apt install -y docker-compose-plugin
}

# 3. Abrir puertos en firewall (Oracle Linux usa iptables por defecto)
echo "[3/6] Configurando firewall..."
# Instalar iptables-persistent para que sobreviva reinicios
apt install -y iptables-persistent

# Abrir puertos HTTP y HTTPS
iptables -I INPUT -p tcp --dport 80 -j ACCEPT
iptables -I INPUT -p tcp --dport 443 -j ACCEPT
netfilter-persistent save

echo ""
echo "IMPORTANTE: Tambien debes abrir los puertos en Oracle Cloud Console:"
echo "  1. Ve a Networking > Virtual Cloud Networks > tu VCN"
echo "  2. Click en la Subnet publica"
echo "  3. Click en la Security List"
echo "  4. Add Ingress Rules:"
echo "     - Source CIDR: 0.0.0.0/0, Protocol: TCP, Port: 80"
echo "     - Source CIDR: 0.0.0.0/0, Protocol: TCP, Port: 443"
echo ""

# 4. Configurar swap (4 GB)
echo "[4/6] Configurando swap..."
if [ ! -f /swapfile ]; then
    fallocate -l 4G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
    echo "Swap de 4 GB configurado."
else
    echo "Swap ya existe."
fi

# 5. Crear directorios de datos
echo "[5/6] Creando directorios..."
mkdir -p /opt/paloma/backups

# 6. Configurar Docker log rotation
echo "[6/6] Configurando log rotation..."
cat > /etc/docker/daemon.json <<'DAEMON_EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
DAEMON_EOF

systemctl restart docker

echo ""
echo "========================================="
echo " Setup completado!"
echo "========================================="
echo ""
echo "Proximos pasos:"
echo "  1. Cerrar sesion y volver a entrar (para grupo docker)"
echo "  2. Clonar el repositorio:"
echo "     git clone <tu-repo> /opt/paloma/app"
echo "  3. Crear archivo de variables de entorno:"
echo "     cp .env.production.example .env.production"
echo "     nano .env.production"
echo "  4. Obtener certificado SSL:"
echo "     bash scripts/ssl-init.sh tu-dominio.com tu@email.com"
echo "  5. Iniciar servicios:"
echo "     docker compose -f docker-compose.prod.yml up -d"
echo "  6. Configurar backup diario:"
echo "     crontab -e"
echo "     0 3 * * * /opt/paloma/app/scripts/backup.sh >> /opt/paloma/backups/backup.log 2>&1"
echo ""
