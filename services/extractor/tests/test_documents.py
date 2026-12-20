import hashlib

import pytest

from extractor.documents import JPEG, PDF, PNG, load_document, pdf_text, sniff_mime
from extractor.errors import UnreadableDocumentError, UnsupportedMediaTypeError
from tests.pdfs import JPEG_BYTES, PNG_BYTES, blank_pdf, encrypted_pdf, text_pdf


@pytest.mark.parametrize(
    ("content", "mime"),
    [(text_pdf(), PDF), (PNG_BYTES, PNG), (JPEG_BYTES, JPEG), (b"GIF89a", None), (b"", None)],
)
def test_sniff_mime_uses_magic_bytes(content, mime):
    assert sniff_mime(content) == mime


def test_loads_a_pdf_with_hash_and_page_count():
    content = text_pdf(["page one"], ["page two"])

    document = load_document(content, "application/pdf", max_pages=5)

    assert document.mime_type == PDF
    assert document.is_pdf
    assert document.page_count == 2
    assert document.sha256 == hashlib.sha256(content).hexdigest()


@pytest.mark.parametrize("declared", [None, "", "application/octet-stream", "image/jpg"])
def test_generic_or_aliased_declared_types_are_accepted(declared):
    assert load_document(JPEG_BYTES, declared, max_pages=5).mime_type == JPEG


def test_declared_type_with_parameters_is_accepted():
    assert load_document(PNG_BYTES, "image/png; charset=binary", max_pages=5).mime_type == PNG


def test_images_have_no_page_count():
    assert load_document(PNG_BYTES, "image/png", max_pages=5).page_count is None


def test_rejects_an_empty_file():
    with pytest.raises(UnreadableDocumentError, match="empty"):
        load_document(b"", "application/pdf", max_pages=5)


def test_rejects_unknown_content():
    with pytest.raises(UnsupportedMediaTypeError):
        load_document(b"<html><script>", "application/pdf", max_pages=5)


def test_rejects_content_that_lies_about_its_type():
    with pytest.raises(UnsupportedMediaTypeError, match="does not match"):
        load_document(PNG_BYTES, "application/pdf", max_pages=5)


def test_rejects_an_encrypted_pdf():
    with pytest.raises(UnreadableDocumentError, match="encrypted"):
        load_document(encrypted_pdf(), PDF, max_pages=5)


@pytest.mark.parametrize("content", [b"%PDF-1.7\n garbage", b"%PDF-" + b"\xff" * 64])
def test_rejects_a_malformed_pdf(content):
    with pytest.raises(UnreadableDocumentError):
        load_document(content, PDF, max_pages=5)


def test_rejects_a_pdf_without_pages():
    with pytest.raises(UnreadableDocumentError, match="no pages"):
        load_document(blank_pdf(0), PDF, max_pages=5)


def test_rejects_a_pdf_with_too_many_pages():
    with pytest.raises(UnreadableDocumentError, match="more than 3 pages"):
        load_document(blank_pdf(4), PDF, max_pages=3)


def test_pdf_text_keeps_page_markers():
    document = load_document(
        text_pdf(["CNPJ 11.222.333/0001-81"], ["TOTAL 1.150,00"]), PDF, max_pages=5
    )

    text = pdf_text(document)

    assert "--- page 1 ---" in text
    assert "11.222.333/0001-81" in text
    assert "TOTAL 1.150,00" in text


def test_pdf_text_is_capped(monkeypatch):
    monkeypatch.setattr("extractor.documents.MAX_TEXT_CHARS", 10)
    document = load_document(text_pdf(["a" * 50], ["b" * 50]), PDF, max_pages=5)

    text = pdf_text(document)

    assert len(text) == 10


class _BrokenPages:
    def __len__(self) -> int:
        raise KeyError("/Kids")

    def __iter__(self):
        raise KeyError("/Kids")


def test_a_broken_page_tree_is_unreadable(monkeypatch):
    monkeypatch.setattr("pypdf.PdfReader.pages", property(lambda _: _BrokenPages()))

    with pytest.raises(UnreadableDocumentError, match="malformed"):
        load_document(text_pdf(["x"]), PDF, max_pages=5)


def test_text_extraction_failure_is_unreadable(monkeypatch):
    document = load_document(text_pdf(["x"]), PDF, max_pages=5)
    monkeypatch.setattr("pypdf.PdfReader.pages", property(lambda _: _BrokenPages()))

    with pytest.raises(UnreadableDocumentError, match="could not read text"):
        pdf_text(document)
