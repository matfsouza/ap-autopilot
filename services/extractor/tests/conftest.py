from collections.abc import AsyncIterator, Callable, Iterator
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI

from extractor.app import create_app
from extractor.providers.base import LlmProvider
from extractor.providers.fake import FakeProvider
from extractor.settings import Settings, get_settings

AppFactory = Callable[..., FastAPI]


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture(autouse=True)
def _isolated_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in ("LLM_PROVIDER", "MAX_UPLOAD_BYTES", "MAX_PDF_PAGES", "LOG_LEVEL"):
        monkeypatch.delenv(name, raising=False)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(_env_file=None, fake_fixtures_dir=tmp_path)


@pytest.fixture
def make_app(settings: Settings) -> AppFactory:
    def factory(
        app_settings: Settings | None = None, provider: LlmProvider | None = None
    ) -> FastAPI:
        app_settings = app_settings or settings
        return create_app(app_settings, provider or FakeProvider(app_settings.fake_fixtures_dir))

    return factory


def client_for(app: FastAPI) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest.fixture
async def client(make_app: AppFactory) -> AsyncIterator[httpx.AsyncClient]:
    async with client_for(make_app()) as c:
        yield c
