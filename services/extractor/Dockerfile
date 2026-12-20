# syntax=docker/dockerfile:1.7

FROM ghcr.io/astral-sh/uv:0.14.0 AS uv

FROM python:3.14-slim AS build
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/.venv
WORKDIR /app

# Dependencies first so code changes do not invalidate this layer.
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project

COPY README.md ./
COPY src ./src
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-editable

FROM python:3.14-slim AS runtime
# pip is not needed at runtime and is one more thing to patch.
RUN python -m pip uninstall --yes --quiet pip \
 && groupadd --system --gid 10001 extractor \
 && useradd --system --uid 10001 --gid extractor --no-create-home --shell /usr/sbin/nologin extractor
WORKDIR /app
COPY --from=build --chown=root:root /app/.venv /app/.venv
COPY --chown=root:root fixtures ./fixtures
ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    FAKE_FIXTURES_DIR=/app/fixtures
USER extractor
EXPOSE 8001
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(urllib.request.urlopen('http://127.0.0.1:8001/healthz', timeout=2).status != 200)"]
CMD ["uvicorn", "extractor.app:app", "--host", "0.0.0.0", "--port", "8001", "--no-access-log", "--no-server-header"]
