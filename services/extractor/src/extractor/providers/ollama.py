import base64
import re
from typing import Any

from fastapi.concurrency import run_in_threadpool

from extractor.documents import Document, pdf_text
from extractor.errors import ProviderError, UnreadableDocumentError
from extractor.llm_schema import JsonSchema
from extractor.prompts import SYSTEM_PROMPT, USER_PROMPT
from extractor.providers.base import Prices, ProviderResult, parse_model_json
from extractor.providers.http import JsonClient
from extractor.settings import ProviderName

MIN_TEXT_CHARS = 20
_PAGE_MARKER = re.compile(r"--- page \d+ ---")


class OllamaProvider:
    """Local models through Ollama's /api/chat.

    Most local models do not read PDFs, so the text layer is extracted with
    pypdf and sent as plain text. Images are passed as-is and need a vision
    model (e.g. qwen2.5vl).
    """

    name = ProviderName.OLLAMA

    def __init__(self, http: JsonClient, *, base_url: str, model: str, prices: Prices) -> None:
        self._http = http
        self._url = f"{base_url.rstrip('/')}/api/chat"
        self.model = model
        self._prices = prices

    async def _user_message(self, document: Document) -> dict[str, Any]:
        if not document.is_pdf:
            images = [base64.b64encode(document.content).decode()]
            return {"role": "user", "content": USER_PROMPT, "images": images}
        text = await run_in_threadpool(pdf_text, document)
        if len(_PAGE_MARKER.sub("", text).strip()) < MIN_TEXT_CHARS:
            raise UnreadableDocumentError(
                "the PDF has no text layer; use a provider that reads scanned documents"
            )
        return {"role": "user", "content": f"{USER_PROMPT}\n\n<document>\n{text}\n</document>"}

    async def extract(self, document: Document, schema: JsonSchema) -> ProviderResult:
        body = {
            "model": self.model,
            "stream": False,
            "format": schema,
            "options": {"temperature": 0},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                await self._user_message(document),
            ],
        }
        data = await self._http.post(self._url, headers={}, body=body)
        message = data.get("message") or {}
        if "content" not in message:
            raise ProviderError("ollama answer has no message", retryable=True)
        return ProviderResult(
            extraction=parse_model_json(str(message["content"])),
            model=str(data.get("model") or self.model),
            usage=self._prices.usage(
                int(data.get("prompt_eval_count", 0)), int(data.get("eval_count", 0))
            ),
        )
