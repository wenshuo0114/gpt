#!/bin/bash
# Partner VPS · 定时备份 app.db（SQLite）
# 安装：复制到 /root/shuogpt-api/scripts/backup-app-db.sh && chmod +x
# Cron 示例（每日 03:15 UTC）：15 3 * * * /root/shuogpt-api/scripts/backup-app-db.sh >> /var/log/shuogpt-backup.log 2>&1

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/root/backups}"
CONTAINER="${SHUOGPT_API_CONTAINER:-shuogpt-api-api-1}"
DB_PATH="${SHUOGPT_DB_PATH:-/data/app.db}"
KEEP="${SHUOGPT_BACKUP_KEEP:-14}"

mkdir -p "$BACKUP_DIR"
TS="$(date +%Y%m%d-%H%M%S)"
DEST="$BACKUP_DIR/app-$TS.db"

docker cp "$CONTAINER:$DB_PATH" "$DEST"
chmod 600 "$DEST"

# 只保留最近 KEEP 份（按文件名排序，删最旧的 app-*.db）
mapfile -t OLD < <(ls -1t "$BACKUP_DIR"/app-*.db 2>/dev/null || true)
if ((${#OLD[@]} > KEEP)); then
  for f in "${OLD[@]:KEEP}"; do
    rm -f "$f"
  done
fi

echo "$(date -Is) backup_ok $DEST size=$(stat -c%s "$DEST" 2>/dev/null || stat -f%z "$DEST") keep=$KEEP"
