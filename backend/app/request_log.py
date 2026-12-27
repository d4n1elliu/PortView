import logging
import time

from starlette.datastructures import MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.observability import log_event, request_context

REQUEST_ID_HEADER = "X-Request-ID"
METHODS = {"GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"}


class RequestLogMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        started = time.perf_counter()
        status = None
        failure = None

        async def send_response(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message)[REQUEST_ID_HEADER] = reference
            await send(message)

        with request_context() as reference:
            try:
                await self.app(scope, receive, send_response)
            except Exception as error:  # noqa: BLE001 - Last boundary before the HTTP server.
                failure = error
                if status is not None:
                    # A stream or background task cannot replace a response already sent.
                    raise RuntimeError(
                        f"Response failed after headers were sent ({reference})"
                    ) from None
                response = JSONResponse(
                    status_code=500,
                    content={
                        "detail": "PortView could not complete the request.",
                        "request_id": reference,
                    },
                )
                await response(scope, receive, send_response)
            finally:
                if status is not None:
                    _log_request(scope, status, started, failure)


def _log_request(scope: Scope, status: int, started: float, error: Exception | None) -> None:
    route = getattr(scope.get("route"), "path", "unmatched")
    if route == "/health" and status == 200 and error is None:
        return
    failed = error is not None or status >= 500
    log_event(
        "request_failed" if failed else "request_completed",
        level=logging.ERROR if failed else logging.INFO,
        error=error,
        method=scope["method"] if scope["method"] in METHODS else "OTHER",
        route=route,
        status=status,
        duration_ms=round((time.perf_counter() - started) * 1000, 2),
    )
