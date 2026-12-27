import logging
from collections.abc import Iterator
from contextlib import contextmanager

from app import config
from app.observability import log_event, logger

_GROUP_KEYS = ("route", "method", "status", "job", "outcome", "error_type")
_EVENT_KEYS = {
    "event_id",
    "timestamp",
    "platform",
    "level",
    "environment",
    "message",
    "tags",
    "fingerprint",
}


def _send_fields(event, hint):
    return {key: value for key, value in event.items() if key in _EVENT_KEYS}


class _ErrorHandler(logging.Handler):
    def __init__(self, client) -> None:
        super().__init__(level=logging.ERROR)
        self.client = client

    def emit(self, record: logging.LogRecord) -> None:
        fields = getattr(record, "portview_event", None)
        if not fields:
            return
        group = {key: str(fields[key]) for key in _GROUP_KEYS if key in fields}
        tags = {key: fields[key] for key in ("request_id", "location") if key in fields}
        try:
            self.client.capture_event(
                {
                    "level": "error",
                    "message": fields["event"],
                    "tags": {**group, **tags},
                    "fingerprint": [fields["event"], *group.values()],
                }
            )
        except Exception as error:  # noqa: BLE001 - Monitoring must not interrupt a request or job.
            log_event("error_reporting_failed", level=logging.WARNING, error=error)


@contextmanager
def error_reporting() -> Iterator[None]:
    if not config.SENTRY_DSN:
        yield
        return

    try:
        from sentry_sdk import Client

        # A private client receives only selected events, never the request or exception object.
        client = Client(
            dsn=config.SENTRY_DSN,
            default_integrations=False,
            auto_enabling_integrations=False,
            auto_session_tracking=False,
            send_client_reports=False,
            debug=False,
            spotlight=False,
            before_send=_send_fields,
        )
    except Exception as error:  # noqa: BLE001 - Local logs remain available if setup fails.
        log_event("error_reporting_unavailable", level=logging.WARNING, error=error)
        yield
        return

    handler = _ErrorHandler(client)
    logger.addHandler(handler)
    try:
        yield
    finally:
        logger.removeHandler(handler)
        handler.close()
        try:
            client.close(timeout=2)
        except Exception as error:  # noqa: BLE001 - Preserve the job exit code.
            log_event("error_reporting_close_failed", level=logging.WARNING, error=error)
