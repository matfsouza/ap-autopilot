import json
import re
from dataclasses import dataclass
from typing import Protocol

from pydantic import ValidationError

from extractor.documents import Document
from extractor.errors import ProviderError
from extractor.llm_schema import JsonSchema
from extractor.schema import RawExtraction, Usage
from extractor.settings import ProviderName

_FENCE = re.compile(r"^\s*```(?:json)?\s*|\s*```\s*$")


@dataclass(frozen=True, slots=True)
class ProviderResult:
    extraction: RawExtraction
    model: str
    usage: Usage


class LlmProvider(Protocol):
    @property
    def name(self) -> ProviderName: ...

    @property
    def model(self) -> str: ...

    async def extract(self, document: Document, schema: JsonSchema) -> ProviderResult: ...


def parse_model_json(text: str) -> RawExtraction:
    """Validates a model answer. Retrying is reasonable: the next sample may be fine."""
    try:
        data = json.loads(_FENCE.sub("", text))
        return RawExtraction.model_validate(data)
    except (json.JSONDecodeError, ValidationError) as exc:
        raise ProviderError("the model answer did not match the schema", retryable=True) from exc


@dataclass(frozen=True, slots=True)
class Prices:
    input_usd_per_mtok: float = 0.0
    output_usd_per_mtok: float = 0.0

    def usage(self, input_tokens: int, output_tokens: int) -> Usage:
        cost = (
            input_tokens * self.input_usd_per_mtok + output_tokens * self.output_usd_per_mtok
        ) / 1_000_000
        return Usage(
            input_tokens=input_tokens, output_tokens=output_tokens, cost_usd=round(cost, 6)
        )
