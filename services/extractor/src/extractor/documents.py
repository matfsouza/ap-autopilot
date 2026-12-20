import hashlib
import io
from dataclasses import dataclass

from pypdf import PdfReader
from pypdf.errors import PyPdfError

from extractor.errors import UnreadableDocumentError, UnsupportedMediaTypeError

PDF = "application/pdf"
PNG = "image/png"
JPEG = "image/jpeg"
SUPPORTED = frozenset({PDF, PNG, JPEG})

_MAGIC = ((b"%PDF-", PDF), (b"\x89PNG\r\n\x1a\n", PNG), (b"\xff\xd8\xff", JPEG))
_GENERIC = frozenset({"", "application/octet-stream"})
_ALIASES = {"image/jpg": JPEG, "image/pjpeg": JPEG, "application/x-pdf": PDF}
# pypdf raises a mix of its own errors and builtins on broken files.
_PDF_ERRORS = (PyPdfError, ValueError, KeyError, TypeError, IndexError, AttributeError, OSError)
MAX_TEXT_CHARS = 60_000


@dataclass(frozen=True, slots=True)
class Document:
    content: bytes
    mime_type: str
    sha256: str
    page_count: int | None = None

    @property
    def is_pdf(self) -> bool:
        return self.mime_type == PDF


def sniff_mime(content: bytes) -> str | None:
    for magic, mime in _MAGIC:
        if content.startswith(magic):
            return mime
    return None


def _open_pdf(content: bytes) -> PdfReader:
    try:
        reader = PdfReader(io.BytesIO(content))
        encrypted = reader.is_encrypted
    except _PDF_ERRORS as exc:
        raise UnreadableDocumentError("the PDF is malformed") from exc
    if encrypted:
        raise UnreadableDocumentError("encrypted PDFs are not supported")
    return reader


def _page_count(content: bytes, max_pages: int) -> int:
    reader = _open_pdf(content)
    try:
        pages = len(reader.pages)
    except _PDF_ERRORS as exc:
        raise UnreadableDocumentError("the PDF is malformed") from exc
    if pages == 0:
        raise UnreadableDocumentError("the PDF has no pages")
    if pages > max_pages:
        raise UnreadableDocumentError(f"the PDF has more than {max_pages} pages")
    return pages


def load_document(content: bytes, declared_type: str | None, *, max_pages: int) -> Document:
    if not content:
        raise UnreadableDocumentError("the file is empty")

    mime = sniff_mime(content)
    if mime is None:
        raise UnsupportedMediaTypeError("only PDF, PNG and JPEG files are accepted")

    declared = (declared_type or "").split(";")[0].strip().lower()
    declared = _ALIASES.get(declared, declared)
    if declared not in _GENERIC and declared != mime:
        raise UnsupportedMediaTypeError("the file content does not match its declared type")

    pages = _page_count(content, max_pages) if mime == PDF else None
    return Document(
        content=content,
        mime_type=mime,
        sha256=hashlib.sha256(content).hexdigest(),
        page_count=pages,
    )


def pdf_text(document: Document) -> str:
    """Plain text of a PDF, for providers that cannot read PDFs natively."""
    reader = _open_pdf(document.content)
    chunks: list[str] = []
    size = 0
    try:
        for number, page in enumerate(reader.pages, start=1):
            text = page.extract_text() or ""
            chunks.append(f"--- page {number} ---\n{text}")
            size += len(text)
            if size >= MAX_TEXT_CHARS:
                break
    except _PDF_ERRORS as exc:
        raise UnreadableDocumentError("could not read text from the PDF") from exc
    return "\n".join(chunks)[:MAX_TEXT_CHARS]
