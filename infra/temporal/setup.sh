#!/bin/sh
# One-shot jobs run from the temporalio/admin-tools image.
#   setup.sh schema     create or upgrade the persistence and visibility schemas
#   setup.sh namespace  register the application namespace once the server is up
# Both are safe to run on every deploy.
set -eu

: "${POSTGRES_SEEDS:?}" "${POSTGRES_USER:?}" "${SQL_PASSWORD:?}"
SCHEMA_DIR=/etc/temporal/schema/postgresql/v12

sql_tool() {
  temporal-sql-tool --plugin postgres12 --ep "$POSTGRES_SEEDS" -p "${DB_PORT:-5432}" \
    -u "$POSTGRES_USER" "$@"
}

schema() {
  for pair in "temporal:temporal" "temporal_visibility:visibility"; do
    db=${pair%%:*}
    dir=${pair##*:}
    sql_tool --db "$db" create 2>/dev/null || echo "database $db already exists"
    sql_tool --db "$db" setup-schema -v 0.0
    sql_tool --db "$db" update-schema -d "$SCHEMA_DIR/$dir/versioned"
  done
}

namespace() {
  ns=${TEMPORAL_NAMESPACE:-default}
  address=${TEMPORAL_ADDRESS:-temporal:7233}
  i=0
  until temporal operator cluster health --address "$address" >/dev/null 2>&1; do
    i=$((i + 1))
    [ "$i" -ge 60 ] && { echo "temporal at $address is not healthy" >&2; exit 1; }
    sleep 2
  done
  if temporal operator namespace describe -n "$ns" --address "$address" >/dev/null 2>&1; then
    echo "namespace $ns already exists"
  else
    temporal operator namespace create -n "$ns" --retention "${TEMPORAL_RETENTION:-30d}" \
      --address "$address"
  fi
}

case "${1:-}" in
  schema) schema ;;
  namespace) namespace ;;
  *) echo "usage: setup.sh schema|namespace" >&2; exit 2 ;;
esac
