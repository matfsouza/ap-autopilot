import base64
import json

import httpx
import pytest

from extractor.errors import ProviderError
from extractor.llm_schema import EXTRACTION_SCHEMA
from extractor.providers.anthropic import AnthropicProvider, to_anthropic_schema
from extractor.providers.base import Prices
from extractor.schema import DocumentType
from tests.pdfs import PNG_BYTES
from tests.providers_support import ANSWER_TEXT, document, json_client

pytestmark = pytest.mark.anyio

URL = "https://anthropic.test/v1/messages"


@pytest.fixture
async def provider():
    async with httpx.AsyncClient() as client:
        yield AnthropicProvider(
            json_client(client, "anthropic"),
            api_key="a-key",
            model="claude-test",
            base_url="https://anthropic.test",
            api_version="2026-10-21",
            max_tokens=2048,
            prices=Prices(input_usd_per_mtok=3, output_usd_per_mtok=15),
        )


def reply(stop: str = "end_turn", text: str = ANSWER_TEXT) -> dict:
    return {
        "model": "claude-test-20261201",
        "stop_reason": stop,
        "content": [{"type": "text", "text": text}],
        "usage": {"input_tokens": 2000, "output_tokens": 300},
    }


def test_schema_conversion_drops_numeric_bounds():
    schema = to_anthropic_schema(EXTRACTION_SCHEMA)

    confidence = schema["properties"]["fields"]["properties"]["supplier_cnpj"]["properties"][
        "confidence"
    ]
    assert confidence == {"type": "number"}
    assert schema["properties"]["items"]["items"]["additionalProperties"] is False


async def test_sends_the_pdf_as_a_document_block(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json=reply())
    doc = document()

    result = await provider.extract(doc, EXTRACTION_SCHEMA)

    request = httpx_mock.get_request()
    assert request.headers["x-api-key"] == "a-key"
    assert request.headers["anthropic-version"] == "2026-10-21"
    body = json.loads(request.read())
    block = body["messages"][0]["content"][0]
    assert block == {
        "type": "document",
        "source": {
            "type": "base64",
            "media_type": "application/pdf",
            "data": base64.b64encode(doc.content).decode(),
        },
    }
    assert body["output_config"]["format"]["type"] == "json_schema"
    assert body["max_tokens"] == 2048
    assert result.extraction.document_type is DocumentType.DANFE
    assert result.model == "claude-test-20261201"
    assert result.usage.cost_usd == pytest.approx(0.0105)


async def test_images_use_an_image_block(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json=reply())

    await provider.extract(document(PNG_BYTES, "image/png"), EXTRACTION_SCHEMA)

    block = json.loads(httpx_mock.get_request().read())["messages"][0]["content"][0]
    assert block["type"] == "image"
    assert block["source"]["media_type"] == "image/png"


async def test_refusal_is_not_retryable(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json=reply(stop="refusal", text=""))

    with pytest.raises(ProviderError, match="declined") as info:
        await provider.extract(document(), EXTRACTION_SCHEMA)

    assert not info.value.retryable


async def test_hitting_max_tokens_is_retryable(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json=reply(stop="max_tokens", text=ANSWER_TEXT[:30]))

    with pytest.raises(ProviderError, match="max_tokens") as info:
        await provider.extract(document(), EXTRACTION_SCHEMA)

    assert info.value.retryable


async def test_overloaded_api_is_retried(provider, httpx_mock):
    httpx_mock.add_response(url=URL, status_code=529)
    body = reply()
    del body["model"], body["usage"]
    httpx_mock.add_response(url=URL, json=body)

    result = await provider.extract(document(), EXTRACTION_SCHEMA)

    assert result.model == "claude-test"
    assert result.usage.cost_usd == 0
