#!/bin/bash
# ==============================================================================
# PlataformaPolitica - Backup diario
# Uso: bash scripts/backup.sh
# Cron: 0 3 * * * /ruta/al/proyecto/scripts/backup.sh >> /opt/paloma/backups/backup.log 2>&1
# ==============================================================================
set -euo pipefail

BACKUP_DIR="/opt/paloma/backups"
DATE=$(date +%Y-%m-%d)
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "[$DATE] Iniciando backup..."

# 1. MongoDB dump
echo "  [1/3] Backup de MongoDB..."
docker compose -f "$PROJECT_DIR/docker-compose.prod.yml" exec -T mongodb \
    mongodump --db paloma_os --archive --gzip > "$BACKUP_DIR/mongo-$DATE.gz" 2>/dev/null

# 2. Sesiones WhatsApp (via docker compose)
echo "  [2/3] Backup de sesiones WhatsApp..."
docker compose -f "$PROJECT_DIR/docker-compose.prod.yml" \
    run --rm -v "$BACKUP_DIR":/backup baileys-bridge \
    tar czf "/backup/baileys-sessions-$DATE.tar.gz" -C /data/instances . 2>/dev/null || \
    echo "  WARN: No se pudo hacer backup de sesiones Baileys"

# 3. Limpiar backups antiguos (mantener ultimos 7 dias)
echo "  [3/3] Limpiando backups antiguos..."
find "$BACKUP_DIR" -name "mongo-*.gz" -mtime +7 -delete 2>/dev/null || true
find "$BACKUP_DIR" -name "baileys-sessions-*.tar.gz" -mtime +7 -delete 2>/dev/null || true

echo "[$DATE] Backup completado."
echo "  - MongoDB: $BACKUP_DIR/mongo-$DATE.gz"
echo "  - Baileys: $BACKUP_DIR/baileys-sessions-$DATE.tar.gz"
