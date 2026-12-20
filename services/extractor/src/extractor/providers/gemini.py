import base64
from typing import Any

from extractor.documents import Document
from extractor.errors import ProviderError
from extractor.llm_schema import JsonSchema
from extractor.prompts import SYSTEM_PROMPT, USER_PROMPT
from extractor.providers.base import Prices, ProviderResult, parse_model_json
from extractor.providers.http import JsonClient
from extractor.settings import ProviderName

_UNSUPPORTED = frozenset({"additionalProperties"})


def to_gemini_schema(schema: JsonSchema) -> JsonSchema:
    """Gemini takes an OpenAPI 3.0 subset: no type unions, `nullable` instead."""
    out: JsonSchema = {}
    for key, value in schema.items():
        if key in _UNSUPPORTED:
            continue
        if key == "type":
            types = value if isinstance(value, list) else [value]
            concrete = [t for t in types if t != "null"]
            out["type"] = concrete[0].upper()
            if len(concrete) < len(types):
                out["nullable"] = True
        elif key == "properties":
            out[key] = {name: to_gemini_schema(sub) for name, sub in value.items()}
        elif key == "items":
            out[key] = to_gemini_schema(value)
        else:
            out[key] = value
    return out


class GeminiProvider:
    name = ProviderName.GEMINI

    def __init__(
        self, http: JsonClient, *, api_key: str, model: str, base_url: str, prices: Prices
    ) -> None:
        self._http = http
        self._api_key = api_key
        self.model = model
        self._url = f"{base_url.rstrip('/')}/models/{model}:generateContent"
        self._prices = prices

    async def extract(self, document: Document, schema: JsonSchema) -> ProviderResult:
        body = {
            "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "inlineData": {
                                "mimeType": document.mime_type,
                                "data": base64.b64encode(document.content).decode(),
                            }
                        },
                        {"text": USER_PROMPT},
                    ],
                }
            ],
            "generationConfig": {
                "temperature": 0,
                "responseMimeType": "application/json",
                "responseSchema": to_gemini_schema(schema),
            },
        }
        data = await self._http.post(
            self._url, headers={"x-goog-api-key": self._api_key}, body=body
        )
        usage = data.get("usageMetadata", {})
        return ProviderResult(
            extraction=parse_model_json(_answer_text(data)),
            model=str(data.get("modelVersion") or self.model),
            usage=self._prices.usage(
                int(usage.get("promptTokenCount", 0)), int(usage.get("candidatesTokenCount", 0))
            ),
        )


def _answer_text(data: dict[str, Any]) -> str:
    candidates = data.get("candidates") or []
    if not candidates:
        reason = (data.get("promptFeedback") or {}).get("blockReason", "no candidates")
        raise ProviderError(f"gemini returned no answer ({reason})")
    candidate = candidates[0]
    finish = candidate.get("finishReason", "STOP")
    if finish not in {"STOP", "MAX_TOKENS"}:
        raise ProviderError(f"gemini stopped early ({finish})")
    parts = (candidate.get("content") or {}).get("parts") or []
    return "".join(str(part.get("text", "")) for part in parts)
