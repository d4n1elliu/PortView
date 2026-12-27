import json
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import UTC, datetime
from uuid import uuid4

_request_id: ContextVar[str | None] = ContextVar("request_id", default=None)
logger = logging.getLogger("app.events")
EVENT_FIELDS = {
    "method",
    "route",
    "status",
    "duration_ms",
    "job",
    "outcome",
    "attempts",
    "ticker",
    "attempted",
    "saved",
    "failed",
    "stale",
    "missing",
    "alerts_failed",
}


@contextmanager
def request_context() -> Iterator[str]:
    reference = uuid4().hex
    token = _request_id.set(reference)
    try:
        yield reference
    finally:
        _request_id.reset(token)


class EventFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        # Other libraries can include URLs, SQL parameters or credentials in messages.
        fields = getattr(record, "portview_event", None) if record.name == logger.name else None
        if fields is None:
            fields = {"event": "library_log", "library": record.name.split(".")[0]}
        return json.dumps(
            {
                "timestamp": datetime.fromtimestamp(record.created, UTC).isoformat(),
                "level": record.levelname,
                **fields,
            },
            separators=(",", ":"),
        )


def configure_logging() -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(EventFormatter())
    logging.basicConfig(level=logging.WARNING, handlers=[handler])
    logger.setLevel(logging.INFO)


def log_event(
    event: str,
    *,
    level: int = logging.INFO,
    error: Exception | None = None,
    **fields: str | float,
) -> None:
    fields = {key: value for key, value in fields.items() if key in EVENT_FIELDS}
    if reference := _request_id.get():
        fields["request_id"] = reference
    if error is not None:
        fields["error_type"] = type(error).__name__
        # Only record where our code failed. Exception text and locals can contain user data.
        trace = error.__traceback__
        while trace:
            module = trace.tb_frame.f_globals.get("__name__", "")
            if module.startswith(("app.", "jobs.")):
                fields["location"] = f"{module}.{trace.tb_frame.f_code.co_name}:{trace.tb_lineno}"
            trace = trace.tb_next
    logger.log(level, event, extra={"portview_event": {"event": event, **fields}})
