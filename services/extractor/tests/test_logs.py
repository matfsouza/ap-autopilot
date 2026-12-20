import json
import logging
import sys

import pytest

from extractor import app as app_module
from extractor.app import create_app
from extractor.logs import JsonFormatter, configure_logging
from extractor.settings import get_settings

pytestmark = pytest.mark.anyio


def _record(**extra: object) -> logging.LogRecord:
    record = logging.LogRecord(
        "extractor.test", logging.INFO, __file__, 1, "hello %s", ("x",), None
    )
    record.__dict__.update(extra)
    return record


def test_formatter_emits_one_json_object_with_extra_fields():
    line = JsonFormatter().format(_record(request_id="abc", status=200))

    payload = json.loads(line)
    assert payload["msg"] == "hello x"
    assert payload["level"] == "info"
    assert payload["request_id"] == "abc"
    assert payload["status"] == 200
    assert payload["ts"].endswith("+00:00")


def _fail() -> None:
    raise RuntimeError("boom")


def test_formatter_includes_the_traceback():
    try:
        _fail()
    except RuntimeError:
        record = logging.LogRecord("x", logging.ERROR, __file__, 1, "failed", None, sys.exc_info())

    payload = json.loads(JsonFormatter().format(record))
    assert "RuntimeError: boom" in payload["exc"]


def test_configure_logging_installs_a_single_json_handler():
    root = logging.getLogger()
    saved = root.handlers[:], root.level
    try:
        configure_logging("debug")
        assert len(root.handlers) == 1
        assert isinstance(root.handlers[0].formatter, JsonFormatter)
        assert root.level == logging.DEBUG
    finally:
        root.handlers[:], level = saved
        root.setLevel(level)


async def test_responses_carry_a_request_id(client):
    response = await client.get("/healthz")

    assert len(response.headers["x-request-id"]) == 32


async def test_a_well_formed_incoming_request_id_is_kept(client):
    response = await client.get("/healthz", headers={"x-request-id": "trace-123"})

    assert response.headers["x-request-id"] == "trace-123"


async def test_a_suspicious_request_id_is_replaced(client):
    response = await client.get("/healthz", headers={"x-request-id": "a\nb" * 50})

    assert response.headers["x-request-id"] != "a\nb" * 50


async def test_access_log_has_method_path_and_status(client, caplog):
    with caplog.at_level(logging.INFO, logger="extractor.http"):
        await client.get("/healthz")

    record = caplog.records[-1]
    assert (record.method, record.path, record.status) == ("GET", "/healthz", 200)


def test_get_settings_is_cached():
    assert get_settings() is get_settings()


async def test_lifespan_configures_logging_from_settings(monkeypatch):
    levels: list[str] = []
    monkeypatch.setattr(app_module, "configure_logging", levels.append)
    monkeypatch.setenv("LOG_LEVEL", "WARNING")
    app = create_app()

    async with app.router.lifespan_context(app):
        pass

    assert levels == ["WARNING"]
