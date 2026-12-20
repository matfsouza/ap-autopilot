import pytest

from extractor.settings import ProviderName, Settings

pytestmark = pytest.mark.anyio


async def test_healthz_defaults_to_the_fake_provider(client):
    response = await client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "provider": "fake"}


@pytest.mark.parametrize("settings", [Settings(_env_file=None, llm_provider="gemini")])
async def test_healthz_reports_the_configured_provider(client):
    response = await client.get("/healthz")

    assert response.json()["provider"] == "gemini"


def test_settings_read_the_provider_from_the_environment(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "ollama")

    assert Settings(_env_file=None).llm_provider is ProviderName.OLLAMA


def test_settings_reject_an_unknown_provider(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "openai")

    with pytest.raises(ValueError, match="llm_provider"):
        Settings(_env_file=None)
