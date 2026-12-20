from collections.abc import AsyncIterator, Callable, Iterator

import httpx
import pytest
from fastapi import FastAPI

from extractor.app import create_app
from extractor.settings import Settings, get_settings


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture(autouse=True)
def _isolated_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in ("LLM_PROVIDER", "MAX_UPLOAD_BYTES", "LOG_LEVEL"):
        monkeypatch.delenv(name, raising=False)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def settings() -> Settings:
    return Settings(_env_file=None)


@pytest.fixture
def make_app() -> Callable[[Settings], FastAPI]:
    def factory(settings: Settings) -> FastAPI:
        app = create_app()
        app.dependency_overrides[get_settings] = lambda: settings
        return app

    return factory


@pytest.fixture
async def client(
    make_app: Callable[[Settings], FastAPI], settings: Settings
) -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=make_app(settings))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
