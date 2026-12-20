import json
from collections.abc import AsyncIterator

import pytest

from extractor.documents import Document
from extractor.errors import ProviderError
from extractor.limits import BodySizeLimit
from extractor.llm_schema import JsonSchema
from extractor.providers.base import ProviderResult
from extractor.settings import ProviderName, Settings
from tests.conftest import client_for
from tests.pdfs import PNG_BYTES, encrypted_pdf, text_pdf

pytestmark = pytest.mark.anyio

INVOICE = text_pdf(["DANFE", "CNPJ: 11.222.333/0001-81", "VALOR TOTAL R$ 1.150,00"])
GOLDEN = {
    "document_type": "danfe",
    "fields": {
        "supplier_cnpj": {
            "value": "11.222.333/0001-81",
            "confidence": 1,
            "evidence": "CNPJ: 11.222.333/0001-81",
        },
        "total_centavos": {"value": 115000, "confidence": 1, "evidence": "VALOR TOTAL R$ 1.150,00"},
    },
    "items": [
        {
            "description": "Parafuso",
            "quantity": 100,
            "unit_price_centavos": 1150,
            "total_centavos": 115000,
        }
    ],
}


class FailingProvider:
    name = ProviderName.GEMINI
    model = "broken"

    def __init__(self, *, retryable: bool) -> None:
        self.retryable = retryable

    async def extract(self, document: Document, schema: JsonSchema) -> ProviderResult:
        raise ProviderError("upstream returned 503", retryable=self.retryable)


@pytest.fixture
def with_golden(settings):
    folder = settings.fake_fixtures_dir
    (folder / "danfe.pdf").write_bytes(INVOICE)
    (folder / "danfe.expected.json").write_text(json.dumps(GOLDEN), encoding="utf-8")


async def test_extracts_a_known_document(client, with_golden):
    response = await client.post(
        "/v1/extract", files={"file": ("danfe.pdf", INVOICE, "application/pdf")}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["document_type"] == "danfe"
    assert body["provider"] == "fake"
    assert body["model"] == "fake-golden"
    assert body["prompt_version"] == "extract-v1"
    assert body["fields"]["supplier_cnpj"] == {
        "value": "11222333000181",
        "confidence": 1.0,
        "evidence": "CNPJ: 11.222.333/0001-81",
    }
    assert body["fields"]["total_centavos"]["value"] == 115000
    assert body["fields"]["due_date"] == {"value": None, "confidence": 0.0, "evidence": None}
    assert body["items"][0]["total_centavos"] == 115000
    assert body["warnings"] == []
    assert body["usage"] == {"input_tokens": 0, "output_tokens": 0, "cost_usd": 0.0}
    assert isinstance(body["latency_ms"], int)


async def test_unknown_document_comes_back_empty(client):
    response = await client.post(
        "/v1/extract", files={"file": ("x.pdf", text_pdf(["?"]), "application/pdf")}
    )

    assert response.status_code == 200
    assert response.json()["document_type"] == "unknown"


async def test_extraction_log_has_no_document_values(client, with_golden, caplog):
    with caplog.at_level("INFO", logger="extractor.extraction"):
        await client.post("/v1/extract", files={"file": ("danfe.pdf", INVOICE, "application/pdf")})

    record = next(r for r in caplog.records if r.message == "extracted")
    dumped = json.dumps(record.__dict__, default=str)
    assert "11222333000181" not in dumped
    assert "115000" not in dumped
    assert record.document_type == "danfe"


async def test_missing_file_field_is_a_bad_request(client):
    response = await client.post("/v1/extract", data={"document": "x"})

    assert response.status_code == 400
    assert response.json()["code"] == "bad_request"


async def test_json_body_is_a_bad_request(client):
    response = await client.post("/v1/extract", json={"file": "x"})

    assert response.status_code == 400


async def test_more_than_one_file_is_refused(client):
    files = [
        ("file", ("a.pdf", INVOICE, "application/pdf")),
        ("file", ("b.pdf", INVOICE, "application/pdf")),
    ]

    response = await client.post("/v1/extract", files=files)

    assert response.status_code == 400
    assert response.json()["code"] == "http_error"


@pytest.mark.parametrize(
    ("content", "declared"),
    [
        (b"GIF89a....", "image/gif"),
        (PNG_BYTES, "application/pdf"),
        (b"MZ\x90\x00", "application/pdf"),
    ],
)
async def test_unsupported_or_disguised_files_get_415(client, content, declared):
    response = await client.post("/v1/extract", files={"file": ("f", content, declared)})

    assert response.status_code == 415
    assert response.json()["retryable"] is False


async def test_encrypted_pdf_gets_422(client):
    response = await client.post(
        "/v1/extract", files={"file": ("e.pdf", encrypted_pdf(), "application/pdf")}
    )

    assert response.status_code == 422
    assert response.json()["code"] == "unreadable_document"


@pytest.fixture
async def small_limit_client(make_app, tmp_path) -> AsyncIterator:
    settings = Settings(_env_file=None, max_upload_bytes=1_000, fake_fixtures_dir=tmp_path)
    async with client_for(make_app(settings)) as client:
        yield client


async def test_file_over_the_limit_gets_413(small_limit_client):
    response = await small_limit_client.post(
        "/v1/extract", files={"file": ("big.pdf", b"%PDF-" + b"0" * 2_000, "application/pdf")}
    )

    assert response.status_code == 413
    assert response.json()["code"] == "payload_too_large"


async def test_declared_length_over_the_limit_is_refused_before_reading(small_limit_client):
    response = await small_limit_client.post(
        "/v1/extract",
        content=b"x",
        headers={"content-type": "multipart/form-data; boundary=b", "content-length": str(10**9)},
    )

    assert response.status_code == 413


async def test_chunked_upload_over_the_limit_gets_413(make_app, tmp_path):
    settings = Settings(_env_file=None, max_upload_bytes=1, fake_fixtures_dir=tmp_path)

    async def body() -> AsyncIterator[bytes]:
        for _ in range(100):
            yield b"0" * 1024

    async with client_for(make_app(settings)) as client:
        response = await client.post(
            "/v1/extract",
            content=body(),
            headers={"content-type": "multipart/form-data; boundary=b"},
        )

    assert response.status_code == 413


async def test_body_limit_ignores_non_http_scopes():
    seen = []

    async def inner(scope, receive, send):
        seen.append(scope["type"])

    await BodySizeLimit(inner, max_body_bytes=1)({"type": "lifespan"}, None, None)

    assert seen == ["lifespan"]


@pytest.mark.parametrize("retryable", [True, False])
async def test_provider_failure_gets_502_with_the_retryable_flag(make_app, retryable):
    async with client_for(make_app(provider=FailingProvider(retryable=retryable))) as client:
        response = await client.post(
            "/v1/extract", files={"file": ("d.pdf", INVOICE, "application/pdf")}
        )

    assert response.status_code == 502
    assert response.json() == {
        "code": "provider_error",
        "message": "upstream returned 503",
        "retryable": retryable,
    }
    assert "x-request-id" in response.headers


async def test_openapi_documents_the_error_responses(client):
    spec = (await client.get("/openapi.json")).json()

    responses = spec["paths"]["/v1/extract"]["post"]["responses"]
    assert {"200", "400", "413", "415", "422", "502"} <= set(responses)
