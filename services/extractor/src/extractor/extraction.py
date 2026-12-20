import logging
import time

from extractor.documents import Document
from extractor.llm_schema import EXTRACTION_SCHEMA
from extractor.postprocess import normalize
from extractor.prompts import PROMPT_VERSION
from extractor.providers.base import LlmProvider
from extractor.schema import ExtractionResponse

log = logging.getLogger("extractor.extraction")


async def extract_document(document: Document, provider: LlmProvider) -> ExtractionResponse:
    started = time.perf_counter()
    result = await provider.extract(document, EXTRACTION_SCHEMA)
    normalized = normalize(result.extraction)
    latency_ms = round((time.perf_counter() - started) * 1000)

    log.info(
        "extracted",
        extra={
            "document_sha256": document.sha256[:16],
            "mime_type": document.mime_type,
            "provider": provider.name.value,
            "model": result.model,
            "document_type": normalized.document_type.value,
            "warnings": sorted({w.code.value for w in normalized.warnings}),
            "input_tokens": result.usage.input_tokens,
            "output_tokens": result.usage.output_tokens,
            "latency_ms": latency_ms,
        },
    )
    return ExtractionResponse(
        document_type=normalized.document_type,
        provider=provider.name,
        model=result.model,
        prompt_version=PROMPT_VERSION,
        fields=normalized.fields,
        items=normalized.items,
        warnings=normalized.warnings,
        usage=result.usage,
        latency_ms=latency_ms,
    )
