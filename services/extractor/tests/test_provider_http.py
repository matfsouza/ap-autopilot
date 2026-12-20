import httpx
import pytest

from extractor.errors import ProviderError
from extractor.providers.http import MAX_BACKOFF_SECONDS, JsonClient, RetryPolicy

pytestmark = pytest.mark.anyio

URL = "https://llm.test/v1/run"


@pytest.fixture
def delays() -> list[float]:
    return []


@pytest.fixture
async def http(delays):
    async def sleep(seconds: float) -> None:
        delays.append(seconds)

    async with httpx.AsyncClient() as client:
        yield JsonClient(client, "testllm", RetryPolicy(max_retries=2, base_delay=0.1, sleep=sleep))


async def call(http: JsonClient) -> dict:
    return await http.post(URL, headers={"x-api-key": "k"}, body={"a": 1})


async def test_returns_the_decoded_answer(http, httpx_mock):
    httpx_mock.add_response(url=URL, json={"ok": True})

    assert await call(http) == {"ok": True}
    request = httpx_mock.get_request()
    assert request.headers["x-api-key"] == "k"
    assert request.read() == b'{"a":1}'


@pytest.mark.parametrize("status", [429, 500, 503, 529])
async def test_retries_retryable_status_codes(http, httpx_mock, delays, status):
    httpx_mock.add_response(url=URL, status_code=status)
    httpx_mock.add_response(url=URL, json={"ok": True})

    assert await call(http) == {"ok": True}
    assert len(delays) == 1


async def test_honours_retry_after_but_caps_it(http, httpx_mock, delays):
    httpx_mock.add_response(url=URL, status_code=429, headers={"retry-after": "3"})
    httpx_mock.add_response(url=URL, status_code=429, headers={"retry-after": "3600"})
    httpx_mock.add_response(url=URL, json={})

    await call(http)

    assert delays == [3.0, MAX_BACKOFF_SECONDS]


async def test_gives_up_after_the_retry_budget_as_retryable(http, httpx_mock, delays):
    for _ in range(3):
        httpx_mock.add_response(url=URL, status_code=503)

    with pytest.raises(ProviderError, match="testllm returned 503") as info:
        await call(http)

    assert info.value.retryable
    assert len(delays) == 2
    assert delays[1] > delays[0]


@pytest.mark.parametrize("status", [400, 401, 403, 404, 413])
async def test_client_errors_fail_fast_and_are_not_retryable(http, httpx_mock, delays, status):
    httpx_mock.add_response(url=URL, status_code=status, json={"error": "secret document text"})

    with pytest.raises(ProviderError) as info:
        await call(http)

    assert not info.value.retryable
    assert "secret" not in info.value.message
    assert delays == []


@pytest.mark.parametrize(
    ("exc", "message"),
    [
        (httpx.ReadTimeout("slow"), "timed out"),
        (httpx.ConnectError("refused"), "could not be reached"),
    ],
)
async def test_network_failures_are_retried(http, httpx_mock, exc, message):
    for _ in range(3):
        httpx_mock.add_exception(exc, url=URL)

    with pytest.raises(ProviderError, match=message) as info:
        await call(http)

    assert info.value.retryable


@pytest.mark.parametrize("content", [b"<html>", b"[1, 2]"])
async def test_non_object_answers_are_retryable_errors(http, httpx_mock, content):
    httpx_mock.add_response(url=URL, content=content)

    with pytest.raises(ProviderError) as info:
        await call(http)

    assert info.value.retryable
