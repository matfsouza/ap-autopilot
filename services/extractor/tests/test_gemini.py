import base64
import json

import httpx
import pytest

from extractor.errors import ProviderError
from extractor.llm_schema import EXTRACTION_SCHEMA
from extractor.prompts import SYSTEM_PROMPT
from extractor.providers.base import Prices
from extractor.providers.gemini import GeminiProvider, to_gemini_schema
from extractor.schema import DocumentType
from tests.providers_support import ANSWER_TEXT, document, json_client

pytestmark = pytest.mark.anyio

URL = "https://gemini.test/v1beta/models/gemini-test:generateContent"


@pytest.fixture
async def provider():
    async with httpx.AsyncClient() as client:
        yield GeminiProvider(
            json_client(client, "gemini"),
            api_key="g-key",
            model="gemini-test",
            base_url="https://gemini.test/v1beta/",
            prices=Prices(input_usd_per_mtok=0.3, output_usd_per_mtok=2.5),
        )


def reply(text: str = ANSWER_TEXT, finish: str = "STOP") -> dict:
    return {
        "candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": finish}],
        "usageMetadata": {"promptTokenCount": 1000, "candidatesTokenCount": 200},
        "modelVersion": "gemini-test-001",
    }


def test_schema_conversion_turns_unions_into_nullable():
    schema = to_gemini_schema(EXTRACTION_SCHEMA)

    value = schema["properties"]["fields"]["properties"]["total_centavos"]["properties"]["value"]
    assert value == {"type": "INTEGER", "nullable": True}
    assert schema["properties"]["items"]["items"]["type"] == "OBJECT"
    assert "additionalProperties" not in json.dumps(schema)


async def test_sends_the_pdf_inline_with_the_key_in_a_header(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json=reply())
    doc = document()

    result = await provider.extract(doc, EXTRACTION_SCHEMA)

    request = httpx_mock.get_request()
    assert request.headers["x-goog-api-key"] == "g-key"
    assert "g-key" not in str(request.url)
    body = json.loads(request.read())
    inline = body["contents"][0]["parts"][0]["inlineData"]
    assert inline == {"mimeType": "application/pdf", "data": base64.b64encode(doc.content).decode()}
    assert body["systemInstruction"]["parts"][0]["text"] == SYSTEM_PROMPT
    assert body["generationConfig"]["responseMimeType"] == "application/json"
    assert body["generationConfig"]["responseSchema"]["type"] == "OBJECT"
    assert result.extraction.document_type is DocumentType.DANFE
    assert result.model == "gemini-test-001"
    assert result.usage.input_tokens == 1000
    assert result.usage.cost_usd == pytest.approx(0.0008)


async def test_falls_back_to_the_configured_model_name(provider, httpx_mock):
    body = reply()
    del body["modelVersion"], body["usageMetadata"]
    httpx_mock.add_response(url=URL, json=body)

    result = await provider.extract(document(), EXTRACTION_SCHEMA)

    assert result.model == "gemini-test"
    assert result.usage.input_tokens == 0


async def test_blocked_prompt_is_not_retryable(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json={"promptFeedback": {"blockReason": "SAFETY"}})

    with pytest.raises(ProviderError, match="SAFETY") as info:
        await provider.extract(document(), EXTRACTION_SCHEMA)

    assert not info.value.retryable


async def test_answer_cut_short_by_safety_is_an_error(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json=reply(finish="SAFETY"))

    with pytest.raises(ProviderError, match="stopped early"):
        await provider.extract(document(), EXTRACTION_SCHEMA)


async def test_truncated_json_is_a_retryable_error(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json=reply(text=ANSWER_TEXT[:40], finish="MAX_TOKENS"))

    with pytest.raises(ProviderError) as info:
        await provider.extract(document(), EXTRACTION_SCHEMA)

    assert info.value.retryable


async def test_candidate_without_parts_is_a_schema_error(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json={"candidates": [{"finishReason": "STOP"}]})

    with pytest.raises(ProviderError, match="schema"):
        await provider.extract(document(), EXTRACTION_SCHEMA)
