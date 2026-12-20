# syntax=docker/dockerfile:1.7
# API and Temporal worker. Build from the repository root:
#   docker build -f infra/docker/node.Dockerfile --target api .

ARG NODE_IMAGE=node:24.14-bookworm-slim

# Only the manifests, so dependency layers survive source changes.
FROM ${NODE_IMAGE} AS manifests
WORKDIR /src
COPY . .
RUN mkdir /out \
 && cp package.json package-lock.json /out/ \
 && find packages services apps -name package.json -not -path '*/node_modules/*' \
      -exec cp --parents {} /out/ \;

# TypeScript output does not depend on the target architecture, so it is
# compiled natively even when the image is for arm64.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /app
COPY --from=manifests /out ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.base.json tsconfig.json ./
COPY packages ./packages
COPY services/api ./services/api
COPY services/workflows ./services/workflows
RUN npx tsc -b

# Runtime dependencies are installed for the target platform: the Temporal
# core bridge ships a native binary per architecture.
FROM ${NODE_IMAGE} AS prod-deps
ARG TARGETARCH
WORKDIR /app
COPY --from=manifests /out ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --no-audit --no-fund \
      -w @ap/api -w @ap/workflows -w @ap/db -w @ap/domain -w @ap/blobs -w @ap/telemetry \
 && rm -rf apps \
 && keep=$([ "$TARGETARCH" = arm64 ] && echo aarch64 || echo x86_64)-unknown-linux-gnu \
 && find node_modules/@temporalio/core-bridge/releases -mindepth 1 -maxdepth 1 ! -name "$keep" \
      -exec rm -rf {} +

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    BLOB_DIR=/data/blobs
WORKDIR /app
COPY --from=prod-deps --chown=root:root /app ./
COPY --from=build --chown=root:root /app/packages/domain/dist ./packages/domain/dist
COPY --from=build --chown=root:root /app/packages/blobs/dist ./packages/blobs/dist
COPY --from=build --chown=root:root /app/packages/telemetry/dist ./packages/telemetry/dist
COPY --from=build --chown=root:root /app/packages/db/dist ./packages/db/dist
COPY --chown=root:root packages/db/migrations ./packages/db/migrations
COPY --from=build --chown=root:root /app/services/workflows/dist ./services/workflows/dist
COPY --from=build --chown=root:root /app/services/api/dist ./services/api/dist
# The blob volume is shared by the API (writes uploads) and the worker (reads them).
RUN mkdir -p /data/blobs && chown node:node /data/blobs
USER node

FROM runtime AS api
WORKDIR /app/services/api
ENV HOST=0.0.0.0 \
    PORT=3001
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--enable-source-maps", "--import", "./dist/instrument.js", "dist/main.js"]

FROM runtime AS worker
WORKDIR /app/services/workflows
CMD ["node", "--enable-source-maps", "--import", "./dist/instrument.js", "dist/worker.js"]
