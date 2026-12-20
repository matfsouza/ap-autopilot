import logging
import re
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Request, Response
from pydantic import BaseModel

from extractor.logs import configure_logging
from extractor.settings import ProviderName, Settings, get_settings

SettingsDep = Annotated[Settings, Depends(get_settings)]

log = logging.getLogger("extractor.http")

_REQUEST_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")


class Health(BaseModel):
    status: Literal["ok"]
    provider: ProviderName


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    configure_logging(get_settings().log_level)
    yield


def _request_id(request: Request) -> str:
    incoming = request.headers.get("x-request-id", "")
    return incoming if _REQUEST_ID.fullmatch(incoming) else uuid.uuid4().hex


def create_app() -> FastAPI:
    app = FastAPI(title="AP Autopilot extractor", version="0.1.0", lifespan=lifespan)

    @app.middleware("http")
    async def access_log(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request_id = _request_id(request)
        request.state.request_id = request_id
        started = time.perf_counter()
        response = await call_next(request)
        response.headers["x-request-id"] = request_id
        log.info(
            "request",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
            },
        )
        return response

    @app.get("/healthz")
    def healthz(settings: SettingsDep) -> Health:
        return Health(status="ok", provider=settings.llm_provider)

    return app


app = create_app()
