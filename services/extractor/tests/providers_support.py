import hashlib
import json

import httpx

from extractor.documents import Document
from extractor.providers.http import JsonClient, RetryPolicy

ANSWER = {
    "document_type": "danfe",
    "fields": {
        "supplier_cnpj": {
            "value": "11.222.333/0001-81",
            "confidence": 0.97,
            "evidence": "11.222.333/0001-81",
        },
        "total_centavos": {"value": 115000, "confidence": 0.95, "evidence": "1.150,00"},
    },
    "items": [],
}
ANSWER_TEXT = json.dumps(ANSWER)


def document(content: bytes = b"%PDF-1.4 fake", mime: str = "application/pdf") -> Document:
    return Document(content=content, mime_type=mime, sha256=hashlib.sha256(content).hexdigest())


async def _no_sleep(_: float) -> None:
    return None


def json_client(client: httpx.AsyncClient, provider: str) -> JsonClient:
    return JsonClient(client, provider, RetryPolicy(max_retries=1, sleep=_no_sleep))
