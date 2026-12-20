import hashlib
import json
from functools import cached_property
from pathlib import Path

from extractor.documents import Document
from extractor.llm_schema import JsonSchema
from extractor.providers.base import ProviderResult
from extractor.schema import RawExtraction, Usage
from extractor.settings import ProviderName

GOLDEN_SUFFIX = ".expected.json"
_DOCUMENT_SUFFIXES = frozenset({".pdf", ".png", ".jpg", ".jpeg"})


class FakeProvider:
    """Answers with the golden file of a known fixture, matched by content hash.

    Anything else gets an empty "unknown" answer. No network, no randomness,
    so CI and local runs see the same output every time.
    """

    name = ProviderName.FAKE
    model = "fake-golden"

    def __init__(self, fixtures_dir: Path) -> None:
        self._fixtures_dir = fixtures_dir

    @cached_property
    def _golden_by_hash(self) -> dict[str, Path]:
        index: dict[str, Path] = {}
        if not self._fixtures_dir.is_dir():
            return index
        for path in sorted(self._fixtures_dir.rglob("*")):
            golden = path.with_name(path.stem + GOLDEN_SUFFIX)
            if path.suffix.lower() in _DOCUMENT_SUFFIXES and golden.is_file():
                index[hashlib.sha256(path.read_bytes()).hexdigest()] = golden
        return index

    async def extract(self, document: Document, schema: JsonSchema) -> ProviderResult:
        golden = self._golden_by_hash.get(document.sha256)
        extraction = (
            RawExtraction.model_validate(json.loads(golden.read_text(encoding="utf-8")))
            if golden
            else RawExtraction()
        )
        return ProviderResult(extraction=extraction, model=self.model, usage=Usage())
