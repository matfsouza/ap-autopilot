import httpx
import pytest

from extractor.providers.anthropic import AnthropicProvider
from extractor.providers.factory import ConfigurationError, build_http_client, build_provider
from extractor.providers.fake import FakeProvider
from extractor.providers.gemini import GeminiProvider
from extractor.providers.ollama import OllamaProvider
from extractor.settings import Settings

pytestmark = pytest.mark.anyio


@pytest.fixture
async def client():
    async with httpx.AsyncClient() as c:
        yield c


@pytest.mark.parametrize(
    ("env", "expected"),
    [
        ({"llm_provider": "fake"}, FakeProvider),
        ({"llm_provider": "ollama"}, OllamaProvider),
        ({"llm_provider": "gemini", "gemini_api_key": "g"}, GeminiProvider),
        ({"llm_provider": "anthropic", "anthropic_api_key": "a"}, AnthropicProvider),
    ],
)
async def test_builds_the_configured_provider(client, env, expected):
    provider = build_provider(Settings(_env_file=None, **env), client)

    assert isinstance(provider, expected)


@pytest.mark.parametrize("name", ["gemini", "anthropic"])
async def test_paid_providers_refuse_to_start_without_a_key(client, name):
    with pytest.raises(ConfigurationError, match="API_KEY"):
        build_provider(Settings(_env_file=None, llm_provider=name), client)


def test_anthropic_version_defaults_to_the_one_agent_eval_ci_sends():
    # Keep in sync with ANTHROPIC_API_VERSION in agent-eval-ci (src/judges/anthropic.ts).
    assert Settings(_env_file=None).anthropic_version == "2026-10-21"


def test_api_keys_never_show_up_in_settings_repr():
    settings = Settings(
        _env_file=None, gemini_api_key="super-secret", anthropic_api_key="also-secret"
    )

    assert "super-secret" not in repr(settings)
    assert "also-secret" not in str(settings.model_dump())


async def test_http_client_has_a_timeout_and_no_redirects():
    async with build_http_client(Settings(_env_file=None, provider_timeout_seconds=12)) as http:
        assert http.timeout.read == 12
        assert http.timeout.connect == 5
        assert http.follow_redirects is False
