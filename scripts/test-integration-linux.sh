#!/usr/bin/env bash
# Runs the integration suite inside a Linux container against the Postgres
# from `npm run dev:infra`. Useful on Windows, where Temporal's time-skipping
# test server cannot start on some builds.
#   scripts/test-integration-linux.sh [vitest filter]
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
MSYS_NO_PATHCONV=1 docker run --rm --add-host=host.docker.internal:host-gateway \
  -e TEST_DATABASE_URL="postgres://ap:ap_dev_only@host.docker.internal:5432/ap_autopilot" \
  -v "$root:/src:ro" -v ap-linux-node-modules:/app node:24 sh -c "
    cd /app && find . -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} +
    cd /src && tar cf - --exclude=node_modules --exclude=dist --exclude=.git --exclude='*.tsbuildinfo' . | (cd /app && tar xf -)
    cd /app && npm ci --no-audit --no-fund >/dev/null && npx vitest run --config vitest.integration.config.ts ${1:-}"
