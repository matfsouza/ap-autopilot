import hashlib
import json

import pytest

from extractor.documents import Document
from extractor.llm_schema import EXTRACTION_SCHEMA
from extractor.providers.factory import ConfigurationError, build_provider
from extractor.providers.fake import FakeProvider
from extractor.schema import DocumentType
from extractor.settings import ProviderName, Settings

pytestmark = pytest.mark.anyio


def _document(content: bytes) -> Document:
    return Document(
        content=content, mime_type="application/pdf", sha256=hashlib.sha256(content).hexdigest()
    )


@pytest.fixture
def fixtures(tmp_path):
    nested = tmp_path / "nfse"
    nested.mkdir()
    (nested / "a.pdf").write_bytes(b"%PDF-a")
    (nested / "a.expected.json").write_text(
        json.dumps({"document_type": "nfse", "scenario": "ignored", "fields": {}, "items": []}),
        encoding="utf-8",
    )
    (tmp_path / "orphan.pdf").write_bytes(b"%PDF-orphan")
    (tmp_path / "notes.txt").write_text("not a document", encoding="utf-8")
    return tmp_path


async def test_answers_with_the_golden_file_matched_by_hash(fixtures):
    result = await FakeProvider(fixtures).extract(_document(b"%PDF-a"), EXTRACTION_SCHEMA)

    assert result.extraction.document_type is DocumentType.NFSE
    assert result.model == "fake-golden"
    assert result.usage.input_tokens == 0


@pytest.mark.parametrize("content", [b"%PDF-orphan", b"%PDF-never-seen"])
async def test_unknown_documents_get_an_empty_answer(fixtures, content):
    result = await FakeProvider(fixtures).extract(_document(content), EXTRACTION_SCHEMA)

    assert result.extraction.document_type is DocumentType.UNKNOWN
    assert result.extraction.fields == {}


async def test_missing_fixtures_dir_is_not_an_error(tmp_path):
    result = await FakeProvider(tmp_path / "nope").extract(_document(b"%PDF-a"), EXTRACTION_SCHEMA)

    assert result.extraction.document_type is DocumentType.UNKNOWN


def test_factory_builds_the_fake_provider(tmp_path):
    provider = build_provider(Settings(_env_file=None, fake_fixtures_dir=tmp_path))

    assert provider.name is ProviderName.FAKE


def test_factory_refuses_providers_it_cannot_build():
    with pytest.raises(ConfigurationError):
        build_provider(Settings(_env_file=None, llm_provider=ProviderName.GEMINI))
