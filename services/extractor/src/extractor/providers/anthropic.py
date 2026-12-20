import base64
from typing import Any

from extractor.documents import Document
from extractor.errors import ProviderError
from extractor.llm_schema import JsonSchema
from extractor.prompts import SYSTEM_PROMPT, USER_PROMPT
from extractor.providers.base import Prices, ProviderResult, parse_model_json
from extractor.providers.http import JsonClient
from extractor.settings import ProviderName

# Structured outputs reject numeric and length constraints with a 400.
_UNSUPPORTED = frozenset({"minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems"})


def to_anthropic_schema(schema: JsonSchema) -> JsonSchema:
    out: JsonSchema = {}
    for key, value in schema.items():
        if key in _UNSUPPORTED:
            continue
        if key == "properties":
            out[key] = {name: to_anthropic_schema(sub) for name, sub in value.items()}
        elif key == "items":
            out[key] = to_anthropic_schema(value)
        else:
            out[key] = value
    return out


class AnthropicProvider:
    name = ProviderName.ANTHROPIC

    def __init__(
        self,
        http: JsonClient,
        *,
        api_key: str,
        model: str,
        base_url: str,
        api_version: str,
        max_tokens: int,
        prices: Prices,
    ) -> None:
        self._http = http
        self._headers = {"x-api-key": api_key, "anthropic-version": api_version}
        self._url = f"{base_url.rstrip('/')}/v1/messages"
        self.model = model
        self._max_tokens = max_tokens
        self._prices = prices

    @staticmethod
    def _content_block(document: Document) -> dict[str, Any]:
        source = {
            "type": "base64",
            "media_type": document.mime_type,
            "data": base64.b64encode(document.content).decode(),
        }
        return {"type": "document" if document.is_pdf else "image", "source": source}

    async def extract(self, document: Document, schema: JsonSchema) -> ProviderResult:
        body = {
            "model": self.model,
            "max_tokens": self._max_tokens,
            "temperature": 0,
            "system": SYSTEM_PROMPT,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        self._content_block(document),
                        {"type": "text", "text": USER_PROMPT},
                    ],
                }
            ],
            "output_config": {
                "format": {"type": "json_schema", "schema": to_anthropic_schema(schema)}
            },
        }
        data = await self._http.post(self._url, headers=self._headers, body=body)
        usage = data.get("usage") or {}
        return ProviderResult(
            extraction=parse_model_json(_answer_text(data)),
            model=str(data.get("model") or self.model),
            usage=self._prices.usage(
                int(usage.get("input_tokens", 0)), int(usage.get("output_tokens", 0))
            ),
        )


def _answer_text(data: dict[str, Any]) -> str:
    stop = data.get("stop_reason")
    if stop == "refusal":
        raise ProviderError("anthropic declined to answer")
    if stop != "end_turn":
        raise ProviderError(f"anthropic stopped early ({stop})", retryable=True)
    blocks = data.get("content") or []
    return "".join(str(b.get("text", "")) for b in blocks if b.get("type") == "text")
