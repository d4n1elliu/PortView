from contextlib import nullcontext
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe

import pytest
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.config import MailSettings
from app.models import PendingRegistration, Role, User
from app.modules.security_activity import service as security_activity
from app.routes import auth
from app.services import mail, registration, users
from app.services.login_limiter import LoginLimiter
from factories import make_user

ADDRESS = "new+member@example.org"
START = "/auth/register"
FINISH = START + "/complete"


@pytest.fixture
def outbox(monkeypatch, db):
    messages = []
    settings = MailSettings(
        "smtp.example.com",
        587,
        "mailer",
        token_urlsafe(),
        "mail@example.com",
        "https://app.example.org",
    )
    monkeypatch.setattr(auth, "_recovery_limiter", LoginLimiter())
    monkeypatch.setattr(auth, "_email_limiter", LoginLimiter(max_failures=3))
    monkeypatch.setattr(auth, "mail_settings", lambda: settings)
    monkeypatch.setattr(registration, "SessionLocal", lambda: nullcontext(db))
    monkeypatch.setattr(mail, "send", lambda *args, **kwargs: messages.append(args))
    return messages


@pytest.fixture
def client(client_with_session, db, outbox):
    return client_with_session(db)


def test_verification_creates_only_a_personal_account_once(db, client, outbox, caplog):
    response = client.post(
        START, json={"email": f" {ADDRESS.upper()} "}, headers={"host": "invalid.example"}
    )
    assert response.status_code == 202
    assert users.find_by_email(db, ADDRESS) is None
    ((_, recipient, _, text),) = outbox
    assert recipient == ADDRESS
    assert "https://app.example.org/create-account#token=" in text
    token = text.split("#token=")[1].split()[0]
    assert token not in response.text and token not in caplog.text
    assert db.get(PendingRegistration, ADDRESS).token_hash == sha256(token.encode()).hexdigest()
    body = {"name": " Visitor ", "token": token, "password": token_urlsafe()}
    for overrides in (
        {"role": "operations"},
        {"email": "other@example.org"},
        {"name": "  "},
        {"password": "x"},
    ):
        invalid = client.post(FINISH, json={**body, **overrides})
        assert invalid.status_code == 422
        assert token not in invalid.text and body["password"] not in invalid.text
    assert client.post(FINISH, json=body).status_code == 201
    assert db.get(PendingRegistration, ADDRESS) is None
    assert client.post(FINISH, json={**body, "password": token_urlsafe()}).status_code == 400
    assert client.get("/auth/me").status_code == 401
    result = client.post("/auth/login", json={"email": ADDRESS, "password": body["password"]})
    assert result.status_code == 200
    assert result.json()["role"] == Role.PERSONAL
    assert result.json()["name"] == "Visitor"
    assert "import_trades" in result.json()["permissions"]
    assert "manage_securities" not in result.json()["permissions"]
    assert "upload_research" not in result.json()["permissions"]
    assert client.get("/cash/balances").json() == []
    assert db.scalar(select(User)).password_hash != body["password"]


def test_duplicate_reserved_and_disabled_accounts_stay_private(client, outbox, save, monkeypatch):
    existing = make_user(user_id=201, is_active=False)
    existing.email = "disabled@example.org"
    save(existing)
    monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", {"blocked@example.org"})
    for email in [ADDRESS, ADDRESS, existing.email, "pm@example.com", "blocked@example.org"]:
        response = client.post(START, json={"email": email})
        assert response.status_code == 202
        assert response.json() == {
            "detail": "If this email can be registered, a verification link will be sent."
        }
    assert len(outbox) == 1


def test_request_rejects_invalid_email_and_unavailable_mail(client, outbox, monkeypatch):
    for email in (
        "@test",
        "a@.org",
        "a@example.org\nBcc: second@example.org",
        "a,b@example.org",
        "a..b@example.org",
    ):
        assert client.post(START, json={"email": email}).status_code == 422
    assert client.post(START, json={"email": ADDRESS, "role": "operations"}).status_code == 422
    monkeypatch.setattr(auth, "mail_settings", lambda: None)
    assert client.post(START, json={"email": ADDRESS}).status_code == 503
    assert not outbox


def test_registration_limits_do_not_block_recovery(client, outbox, monkeypatch):
    monkeypatch.setattr(auth, "_recovery_limiter", LoginLimiter(max_failures=1))
    assert client.post(START, json={"email": ADDRESS}).status_code == 202
    limited = client.post(START, json={"email": ADDRESS})
    assert limited.status_code == 429 and int(limited.headers["Retry-After"]) > 0
    assert client.post("/auth/forgot-password", json={"email": ADDRESS}).status_code == 202


def test_old_expired_and_superseded_links_cannot_create_an_account(db, save):
    now = datetime.now(UTC)
    expired = registration.issue_link(db, ADDRESS, now - timedelta(hours=1))
    assert not registration.complete(db, expired, "New user", token_urlsafe())
    old = registration.issue_link(db, ADDRESS, now - timedelta(minutes=3))
    new = registration.issue_link(db, ADDRESS, now)
    assert old and new and old != new
    assert not registration.complete(db, old, "New user", token_urlsafe())
    assert users.find_by_email(db, ADDRESS) is None
    original = make_user(Role.OPERATIONS, user_id=203)
    original.email = ADDRESS
    save(original)
    assert not registration.complete(db, new, "New user", token_urlsafe())
    db.refresh(original)
    assert original.role == Role.OPERATIONS
    assert original.name == "Test operations"


def test_cleanup_only_removes_expired_requests_and_duplicate_requests_keep_the_link(
    db, monkeypatch
):
    now = datetime.now(UTC)
    registration.issue_link(db, "expired@example.org", now - timedelta(hours=1))
    token = registration.issue_link(db, ADDRESS, now)
    assert registration.issue_link(db, ADDRESS, now + timedelta(seconds=30)) is None
    monkeypatch.setattr(
        security_activity,
        "SessionLocal",
        sessionmaker(bind=db.connection(), join_transaction_mode="create_savepoint"),
    )
    security_activity.purge()
    assert db.scalars(select(PendingRegistration.email)).all() == [ADDRESS]
    assert registration.complete(db, token, "New member", token_urlsafe())
