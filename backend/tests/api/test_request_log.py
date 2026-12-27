import json
from uuid import UUID

from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

from app.config import CORS_ORIGINS
from app.database import get_db
from app.main import app
from app.observability import EventFormatter


def events(caplog):
    formatter = EventFormatter()
    return [
        json.loads(formatter.format(record))
        for record in caplog.records
        if record.name == "app.events"
    ]


def test_request_reference_and_route_do_not_include_user_input(caplog):
    client = TestClient(app)
    response = client.get(
        "/holdings/PRIVATE",
        params={"token": "query-secret"},
        headers={"X-Request-ID": "untrusted", "Authorization": "Bearer hidden"},
    )
    assert response.status_code == 401
    (event,) = events(caplog)
    reference = response.headers["x-request-id"]
    assert UUID(hex=reference).version == 4
    assert event["request_id"] == reference
    assert event["event"] == "request_completed"
    assert event["method"] == "GET"
    assert event["route"] == "/holdings/{ticker}"
    assert event["status"] == 401
    assert event["duration_ms"] >= 0
    assert event["level"] == "INFO"
    assert not any(
        value in str(event) for value in ("PRIVATE", "query-secret", "untrusted", "hidden")
    )


def test_unknown_paths_are_never_logged(caplog):
    response = TestClient(app).get("/private-link")
    assert response.status_code == 404
    (event,) = events(caplog)
    assert event["route"] == "unmatched"
    assert "private-link" not in str(event)


def test_the_health_check_has_a_fresh_reference_but_no_log_noise(caplog):
    client = TestClient(app)
    assert (
        client.get("/health").headers["x-request-id"]
        != client.get("/health").headers["x-request-id"]
    )
    assert events(caplog) == []


def test_unexpected_failure_returns_one_safe_traceable_response(caplog, monkeypatch):
    def fail():
        raise ValueError("private database details")

    monkeypatch.setitem(app.dependency_overrides, get_db, fail)
    response = TestClient(app).get("/health/db", headers={"Origin": CORS_ORIGINS[0]})
    assert response.status_code == 500
    assert response.headers["access-control-allow-origin"] == CORS_ORIGINS[0]
    assert "X-Request-ID" in response.headers["access-control-expose-headers"]
    (event,) = events(caplog)
    assert response.json() == {
        "detail": "PortView could not complete the request.",
        "request_id": response.headers["x-request-id"],
    }
    assert event["request_id"] == response.json()["request_id"]
    assert event["event"] == "request_failed"
    assert event["error_type"] == "ValueError"
    assert event["level"] == "ERROR"
    assert event["status"] == 500
    assert "private" not in str(event) + response.text + caplog.text


def test_handled_database_failure_keeps_its_public_detail_and_reference(
    client_with_session, caplog
):
    class Offline:
        def execute(self, query):
            raise SQLAlchemyError("private hostname")

    response = client_with_session(Offline()).get("/health/db")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database is unreachable"}
    failure, request = events(caplog)
    assert failure["request_id"] == request["request_id"] == response.headers["x-request-id"]
    assert failure["error_type"] == "SQLAlchemyError"
    assert request["level"] == "ERROR"
    assert "private hostname" not in str(failure) + str(request)
