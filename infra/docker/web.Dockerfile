# syntax=docker/dockerfile:1.7
# Dashboard as static files behind Caddy, which also terminates TLS and
# proxies /api to the API container. Build from the repository root:
#   docker build -f infra/docker/web.Dockerfile .

ARG NODE_IMAGE=node:24.14-bookworm-slim

FROM ${NODE_IMAGE} AS manifests
WORKDIR /src
COPY . .
RUN mkdir /out \
 && cp package.json package-lock.json /out/ \
 && find packages services apps -name package.json -not -path '*/node_modules/*' \
      -exec cp --parents {} /out/ \;

# Static output is the same on every architecture, so build it natively.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /app
COPY --from=manifests /out ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund -w @ap/web
COPY tsconfig.base.json ./
COPY packages/domain ./packages/domain
COPY apps/web ./apps/web
# Empty means same origin: Caddy serves the SPA and /api from one host.
ARG VITE_API_URL=""
RUN VITE_API_URL="$VITE_API_URL" npm run build -w @ap/web

FROM caddy:2.11.9-alpine AS web
RUN addgroup -S -g 10001 caddy \
 && adduser -S -u 10001 -G caddy -H -s /sbin/nologin caddy \
 && mkdir -p /data/caddy /config/caddy \
 && chown -R caddy:caddy /data /config
COPY --chown=root:root infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build --chown=root:root /app/apps/web/dist /srv
USER caddy
# Unprivileged ports inside the container; compose maps 80 and 443 onto them.
EXPOSE 8080 8443 8443/udp
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:2019/config/"]
