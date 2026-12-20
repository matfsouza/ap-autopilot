import logging
import re
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException as StarletteHTTPException

from extractor.documents import load_document
from extractor.errors import BadRequestError, ExtractorError, PayloadTooLargeError
from extractor.extraction import extract_document
from extractor.limits import MULTIPART_OVERHEAD_BYTES, BodySizeLimit
from extractor.logs import configure_logging
from extractor.providers.base import LlmProvider
from extractor.providers.factory import build_http_client, build_provider
from extractor.schema import ExtractionResponse
from extractor.settings import ProviderName, Settings, get_settings

log = logging.getLogger("extractor.http")

_REQUEST_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")
_READ_CHUNK = 256 * 1024


class Health(BaseModel):
    status: Literal["ok"]
    provider: ProviderName


class ErrorBody(BaseModel):
    code: str
    message: str
    retryable: bool


def get_settings_from_app(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_provider(request: Request) -> LlmProvider:
    provider: LlmProvider = request.app.state.provider
    return provider


SettingsDep = Annotated[Settings, Depends(get_settings_from_app)]
ProviderDep = Annotated[LlmProvider, Depends(get_provider)]


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    configure_logging(settings.log_level)
    async with build_http_client(settings) as client:
        if app.state.provider is None:
            app.state.provider = build_provider(settings, client)
        log.info("extractor started", extra={"provider": settings.llm_provider.value})
        yield


def _request_id(request: Request) -> str:
    incoming = request.headers.get("x-request-id", "")
    return incoming if _REQUEST_ID.fullmatch(incoming) else uuid.uuid4().hex


def _error(status: int, code: str, message: str, *, retryable: bool = False) -> JSONResponse:
    body = ErrorBody(code=code, message=message, retryable=retryable)
    return JSONResponse(status_code=status, content=body.model_dump())


async def _read_upload(upload: UploadFile, limit: int) -> bytes:
    chunks: list[bytes] = []
    size = 0
    while chunk := await upload.read(_READ_CHUNK):
        size += len(chunk)
        if size > limit:
            raise PayloadTooLargeError("the file is larger than the limit")
        chunks.append(chunk)
    return b"".join(chunks)


def create_app(settings: Settings | None = None, provider: LlmProvider | None = None) -> FastAPI:
    settings = settings or get_settings()
    app = FastAPI(title="AP Autopilot extractor", version="0.1.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.provider = provider
    app.add_middleware(
        BodySizeLimit, max_body_bytes=settings.max_upload_bytes + MULTIPART_OVERHEAD_BYTES
    )

    @app.exception_handler(ExtractorError)
    async def extractor_error(request: Request, exc: ExtractorError) -> JSONResponse:
        log.warning(
            "request failed",
            extra={"path": request.url.path, "code": exc.code, "status": exc.status_code},
        )
        return _error(exc.status_code, exc.code, exc.message, retryable=exc.retryable)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        return _error(exc.status_code, "http_error", str(exc.detail))

    @app.middleware("http")
    async def access_log(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request_id = _request_id(request)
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

    @app.post(
        "/v1/extract",
        responses={code: {"model": ErrorBody} for code in (400, 413, 415, 422, 502)},
    )
    async def extract(
        request: Request, settings: SettingsDep, provider: ProviderDep
    ) -> ExtractionResponse:
        declared_length = request.headers.get("content-length", "")
        limit = settings.max_upload_bytes
        if declared_length.isdigit() and int(declared_length) > limit + MULTIPART_OVERHEAD_BYTES:
            raise PayloadTooLargeError("the upload is larger than the limit")

        async with request.form(max_files=1, max_fields=5) as form:
            upload = form.get("file")
            if not isinstance(upload, UploadFile):
                raise BadRequestError("send the document as a multipart field named 'file'")
            content = await _read_upload(upload, limit)
            declared_type = upload.content_type

        document = await run_in_threadpool(
            load_document, content, declared_type, max_pages=settings.max_pdf_pages
        )
        return await extract_document(document, provider)

    return app


app = create_app()
