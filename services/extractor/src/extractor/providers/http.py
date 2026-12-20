import asyncio
import logging
import random
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import httpx

from extractor.errors import ProviderError

log = logging.getLogger("extractor.providers")

RETRYABLE_STATUS = frozenset({408, 409, 429, 500, 502, 503, 504, 529})
MAX_BACKOFF_SECONDS = 10.0

Sleep = Callable[[float], Awaitable[None]]


@dataclass(frozen=True, slots=True)
class RetryPolicy:
    max_retries: int = 2
    base_delay: float = 0.5
    sleep: Sleep = asyncio.sleep


def _delay(policy: RetryPolicy, attempt: int, response: httpx.Response | None) -> float:
    retry_after = response.headers.get("retry-after", "") if response is not None else ""
    if retry_after.isdigit():
        return min(float(retry_after), MAX_BACKOFF_SECONDS)
    jitter = random.uniform(0, policy.base_delay)  # noqa: S311
    return min(policy.base_delay * 2**attempt + jitter, MAX_BACKOFF_SECONDS)


@dataclass(frozen=True, slots=True)
class JsonClient:
    """POSTs JSON for one provider, retrying only what can succeed later.

    Error messages carry the provider and status code but never the response
    body or the request headers, which can echo document text or API keys.
    """

    client: httpx.AsyncClient
    provider: str
    policy: RetryPolicy

    async def post(
        self, url: str, *, headers: dict[str, str], body: dict[str, Any]
    ) -> dict[str, Any]:
        provider, policy = self.provider, self.policy
        attempt = 0
        while True:
            response: httpx.Response | None = None
            try:
                response = await self.client.post(url, headers=headers, json=body)
            except httpx.TimeoutException:
                reason = "timed out"
            except httpx.TransportError:
                reason = "could not be reached"
            else:
                if response.is_success:
                    return _decode(response, provider)
                if response.status_code not in RETRYABLE_STATUS:
                    raise ProviderError(f"{provider} rejected the request ({response.status_code})")
                reason = f"returned {response.status_code}"

            if attempt >= policy.max_retries:
                raise ProviderError(f"{provider} {reason}", retryable=True)
            delay = _delay(policy, attempt, response)
            log.warning(
                "provider retry",
                extra={
                    "provider": provider,
                    "reason": reason,
                    "attempt": attempt + 1,
                    "delay_s": delay,
                },
            )
            await policy.sleep(delay)
            attempt += 1


def _decode(response: httpx.Response, provider: str) -> dict[str, Any]:
    try:
        data = response.json()
    except ValueError as exc:
        raise ProviderError(f"{provider} sent a non-json answer", retryable=True) from exc
    if not isinstance(data, dict):
        raise ProviderError(f"{provider} sent an unexpected answer", retryable=True)
    return data
