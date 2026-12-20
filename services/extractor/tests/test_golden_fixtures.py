import json
from pathlib import Path

import pytest

from extractor.documents import load_document, pdf_text
from extractor.parsing import squash
from extractor.providers.fake import FakeProvider
from extractor.settings import Settings
from scripts.generate_fixtures import write_all
from tests.conftest import client_for

FIXTURES = Path(__file__).resolve().parent.parent / "fixtures"
PDFS = sorted(FIXTURES.rglob("*.pdf"))


def _golden(pdf: Path) -> dict:
    return json.loads(pdf.with_name(pdf.stem + ".expected.json").read_text(encoding="utf-8"))


def _id(pdf: Path) -> str:
    return pdf.relative_to(FIXTURES).with_suffix("").as_posix()


def test_there_is_a_golden_file_for_every_fixture():
    assert 10 <= len(PDFS) <= 15
    goldens = sorted(FIXTURES.rglob("*.expected.json"))
    assert len(goldens) == len(PDFS)


def test_fixtures_match_what_the_generator_produces(tmp_path):
    write_all(tmp_path)

    for pdf in PDFS:
        regenerated = tmp_path / pdf.relative_to(FIXTURES)
        assert regenerated.read_bytes() == pdf.read_bytes(), f"{_id(pdf)} is stale"
        golden = regenerated.with_name(regenerated.stem + ".expected.json")
        assert json.loads(golden.read_text(encoding="utf-8")) == _golden(pdf)


@pytest.mark.parametrize("pdf", PDFS, ids=_id)
def test_golden_evidence_is_printed_in_the_document(pdf):
    text = squash(pdf_text(load_document(pdf.read_bytes(), "application/pdf", max_pages=20)))

    for name, field in _golden(pdf)["fields"].items():
        assert field["evidence"] in text, f"{name}: {field['evidence']!r} not found"


@pytest.mark.anyio
@pytest.mark.parametrize("pdf", PDFS, ids=_id)
async def test_fake_provider_round_trip_raises_the_expected_warnings(make_app, pdf):
    settings = Settings(_env_file=None, fake_fixtures_dir=FIXTURES)
    golden = _golden(pdf)

    async with client_for(make_app(settings, FakeProvider(FIXTURES))) as client:
        response = await client.post(
            "/v1/extract", files={"file": (pdf.name, pdf.read_bytes(), "application/pdf")}
        )

    assert response.status_code == 200
    body = response.json()
    assert body["document_type"] == golden["document_type"]
    assert sorted({w["code"] for w in body["warnings"]}) == golden["expected_warnings"]
