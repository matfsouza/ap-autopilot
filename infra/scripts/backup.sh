#!/bin/sh
# Nightly logical backup of the app and Temporal databases.
#   crontab: 15 3 * * * /opt/ap-autopilot/infra/scripts/backup.sh >> /var/log/ap-backup.log 2>&1
# Keeps BACKUP_KEEP_DAYS of dumps in BACKUP_DIR. Copy them off the VM too
# (docs/deploy.md): a backup on the same disk does not survive losing the disk.
set -eu

COMPOSE_DIR=${COMPOSE_DIR:-/opt/ap-autopilot/infra}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/ap-autopilot}
BACKUP_KEEP_DAYS=${BACKUP_KEEP_DAYS:-14}
stamp=$(date -u +%Y%m%dT%H%M%SZ)

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
cd "$COMPOSE_DIR"

for db in ap_autopilot temporal temporal_visibility; do
  out="$BACKUP_DIR/$db-$stamp.dump"
  docker compose --env-file prod.env -f docker-compose.prod.yml exec -T postgres \
    pg_dump -U postgres --format=custom "$db" > "$out.partial"
  mv "$out.partial" "$out"
  echo "$(date -u +%FT%TZ) wrote $out ($(du -h "$out" | cut -f1))"
done

find "$BACKUP_DIR" -name '*.dump' -mtime +"$BACKUP_KEEP_DAYS" -delete
