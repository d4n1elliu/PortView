import asyncio
import json
import logging
from uuid import uuid4

import pytest

from app.observability import EventFormatter, log_event, request_context
from app.request_log import RequestLogMiddleware


def test_formatter_excludes_unapproved_fields_and_exception_text(caplog):
    secret = uuid4().hex
    try:
        raise ValueError("private message")
    except ValueError as error:
        log_event("example", level=logging.ERROR, error=error, body="private body", password=secret)
        logging.getLogger("httpx").exception("private URL")
    entries = [EventFormatter().format(record) for record in caplog.records]
    assert len(entries) == 2
    assert json.loads(entries[0])["error_type"] == "ValueError"
    assert json.loads(entries[1])["event"] == "library_log"
    assert "private" not in "".join(entries)
    assert secret not in "".join(entries)


def test_concurrent_requests_and_worker_threads_keep_their_own_id(caplog):
    caplog.set_level(logging.INFO, logger="app.events")

    async def task():
        with request_context() as reference:
            await asyncio.to_thread(log_event, "worker")
            return reference

    async def run():
        return await asyncio.gather(task(), task())

    references = asyncio.run(run())
    log_event("outside_request")
    entries = [record.portview_event for record in caplog.records if record.name == "app.events"]
    assert len(set(references)) == 2
    assert {e["request_id"] for e in entries if e["event"] == "worker"} == set(references)
    assert "request_id" not in entries[-1]


def test_failed_stream_never_writes_a_second_response_or_exposes_the_exception(caplog):
    sent = []

    async def stream(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        raise ValueError("private contents")

    async def send(message):
        sent.append(message)

    with pytest.raises(RuntimeError, match="after headers") as raised:
        asyncio.run(RequestLogMiddleware(stream)({"type": "http", "method": "POST"}, None, send))
    assert len(sent) == 1
    assert "private" not in str(raised.value) + caplog.text
    assert raised.value.__suppress_context__
    (event,) = [record.portview_event for record in caplog.records if record.name == "app.events"]
    assert event["event"] == "request_failed"
    assert event["status"] == 200
    assert event["error_type"] == "ValueError"
    assert event["request_id"] in str(raised.value)
