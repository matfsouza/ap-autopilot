from typing import Annotated, Literal

from fastapi import Depends, FastAPI
from pydantic import BaseModel

from extractor.settings import ProviderName, Settings, get_settings

SettingsDep = Annotated[Settings, Depends(get_settings)]


class Health(BaseModel):
    status: Literal["ok"]
    provider: ProviderName


def create_app() -> FastAPI:
    app = FastAPI(title="AP Autopilot extractor", version="0.1.0")

    @app.get("/healthz")
    def healthz(settings: SettingsDep) -> Health:
        return Health(status="ok", provider=settings.llm_provider)

    return app


app = create_app()
