from extractor.providers.base import LlmProvider
from extractor.providers.fake import FakeProvider
from extractor.settings import ProviderName, Settings


class ConfigurationError(RuntimeError):
    pass


def build_provider(settings: Settings) -> LlmProvider:
    if settings.llm_provider is ProviderName.FAKE:
        return FakeProvider(settings.fake_fixtures_dir)
    raise ConfigurationError(f"provider {settings.llm_provider} is not available yet")
