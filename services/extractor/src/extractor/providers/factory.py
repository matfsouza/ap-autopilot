import httpx

from extractor.providers.anthropic import AnthropicProvider
from extractor.providers.base import LlmProvider, Prices
from extractor.providers.fake import FakeProvider
from extractor.providers.gemini import GeminiProvider
from extractor.providers.http import JsonClient, RetryPolicy
from extractor.providers.ollama import OllamaProvider
from extractor.settings import ProviderName, Settings


class ConfigurationError(RuntimeError):
    pass


def build_http_client(settings: Settings) -> httpx.AsyncClient:
    timeout = httpx.Timeout(settings.provider_timeout_seconds, connect=5.0)
    return httpx.AsyncClient(timeout=timeout, follow_redirects=False)


def build_provider(settings: Settings, client: httpx.AsyncClient) -> LlmProvider:
    name = settings.llm_provider
    if name is ProviderName.FAKE:
        return FakeProvider(settings.fake_fixtures_dir)

    http = JsonClient(client, name.value, RetryPolicy(max_retries=settings.provider_max_retries))
    prices = Prices(settings.llm_input_usd_per_mtok, settings.llm_output_usd_per_mtok)

    if name is ProviderName.OLLAMA:
        return OllamaProvider(
            http, base_url=settings.ollama_base_url, model=settings.ollama_model, prices=prices
        )
    if name is ProviderName.GEMINI:
        if settings.gemini_api_key is None:
            raise ConfigurationError("LLM_PROVIDER=gemini needs GEMINI_API_KEY")
        return GeminiProvider(
            http,
            api_key=settings.gemini_api_key.get_secret_value(),
            model=settings.gemini_model,
            base_url=settings.gemini_base_url,
            prices=prices,
        )
    if settings.anthropic_api_key is None:
        raise ConfigurationError("LLM_PROVIDER=anthropic needs ANTHROPIC_API_KEY")
    return AnthropicProvider(
        http,
        api_key=settings.anthropic_api_key.get_secret_value(),
        model=settings.anthropic_model,
        base_url=settings.anthropic_base_url,
        api_version=settings.anthropic_version,
        max_tokens=settings.anthropic_max_tokens,
        prices=prices,
    )
