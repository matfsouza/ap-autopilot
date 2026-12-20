import base64
import json

import httpx
import pytest

from extractor.documents import load_document
from extractor.errors import ProviderError, UnreadableDocumentError
from extractor.llm_schema import EXTRACTION_SCHEMA
from extractor.providers.base import Prices
from extractor.providers.ollama import OllamaProvider
from extractor.schema import DocumentType
from tests.pdfs import PNG_BYTES, blank_pdf, text_pdf
from tests.providers_support import ANSWER_TEXT, document, json_client

pytestmark = pytest.mark.anyio

URL = "http://ollama.test:11434/api/chat"
REPLY = {
    "model": "qwen-test",
    "message": {"role": "assistant", "content": ANSWER_TEXT},
    "prompt_eval_count": 900,
    "eval_count": 150,
}


@pytest.fixture
async def provider():
    async with httpx.AsyncClient() as client:
        yield OllamaProvider(
            json_client(client, "ollama"),
            base_url="http://ollama.test:11434/",
            model="qwen-test",
            prices=Prices(),
        )


def pdf_document(*lines: str):
    return load_document(text_pdf(list(lines)), "application/pdf", max_pages=5)


async def test_sends_pdf_text_and_the_schema_as_format(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json=REPLY)

    result = await provider.extract(
        pdf_document("CNPJ 11.222.333/0001-81", "TOTAL 1.150,00"), EXTRACTION_SCHEMA
    )

    body = json.loads(httpx_mock.get_request().read())
    assert body["format"] == EXTRACTION_SCHEMA
    assert body["stream"] is False
    assert body["messages"][0]["role"] == "system"
    assert "TOTAL 1.150,00" in body["messages"][1]["content"]
    assert "images" not in body["messages"][1]
    assert result.extraction.document_type is DocumentType.DANFE
    assert (result.usage.input_tokens, result.usage.output_tokens) == (900, 150)
    assert result.model == "qwen-test"


async def test_images_are_sent_as_base64(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json=REPLY)

    await provider.extract(document(PNG_BYTES, "image/png"), EXTRACTION_SCHEMA)

    message = json.loads(httpx_mock.get_request().read())["messages"][1]
    assert message["images"] == [base64.b64encode(PNG_BYTES).decode()]


async def test_scanned_pdf_without_text_is_unreadable(provider):
    scanned = load_document(blank_pdf(1), "application/pdf", max_pages=5)

    with pytest.raises(UnreadableDocumentError, match="no text layer"):
        await provider.extract(scanned, EXTRACTION_SCHEMA)


async def test_answer_without_message_is_retryable(provider, httpx_mock):
    httpx_mock.add_response(url=URL, json={"model": "qwen-test", "done": True})

    with pytest.raises(ProviderError) as info:
        await provider.extract(
            pdf_document("some invoice text here, long enough"), EXTRACTION_SCHEMA
        )

    assert info.value.retryable


async def test_unreachable_ollama_is_retryable(provider, httpx_mock):
    httpx_mock.add_exception(httpx.ConnectError("refused"), url=URL, is_reusable=True)

    with pytest.raises(ProviderError, match="could not be reached") as info:
        await provider.extract(
            pdf_document("some invoice text here, long enough"), EXTRACTION_SCHEMA
        )

    assert info.value.retryable
