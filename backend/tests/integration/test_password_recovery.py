from contextlib import nullcontext
from datetime import UTC, datetime, timedelta
from hashlib import sha256

import pytest

from app.config import MailSettings
from app.models import Role
from app.routes import auth
from app.services import mail, password_recovery, users
from app.services.login_limiter import LoginLimiter
from factories import USER_PASSWORD, make_user, sign_in

MAIL = MailSettings(
    "smtp.example.com", 587, "mailer", "fake", "mail@example.com", "https://app.example.com"
)
NEW = "a different test password"


@pytest.fixture
def user(save):
    return save(make_user())


@pytest.fixture
def outbox(monkeypatch, db):
    messages = []
    monkeypatch.setattr(auth, "_recovery_limiter", LoginLimiter())
    monkeypatch.setattr(auth, "_email_limiter", LoginLimiter(max_failures=3))
    monkeypatch.setattr(auth, "mail_settings", lambda: MAIL)
    monkeypatch.setattr(password_recovery, "SessionLocal", lambda: nullcontext(db))
    monkeypatch.setattr(mail, "send", lambda *args: messages.append(args))
    return messages


@pytest.fixture
def client(client_with_session, db):
    return client_with_session(db)


def request_link(client, email):
    return client.post(
        "/auth/forgot-password", json={"email": email}, headers={"host": "untrusted.example"}
    )


def reset(client, token, password=NEW):
    return client.post("/auth/reset-password", json={"token": token, "new_password": password})


def first_token(client, user, outbox):
    response = request_link(client, user.email)
    assert response.status_code == 202
    return outbox[0][3].split("#token=")[1].split()[0]


def test_recovery_is_private_and_uses_the_trusted_site(client, user, outbox, caplog):
    known = request_link(client, f" {user.email.upper()} ")
    unknown = request_link(client, "nobody@example.com")
    repeated = request_link(client, user.email)
    assert known.status_code == unknown.status_code == repeated.status_code == 202
    assert known.json() == unknown.json() == repeated.json()
    assert known.json() == {
        "detail": "If the account is eligible, a password reset link will be sent."
    }
    assert len(outbox) == 1
    _, recipient, _, text = outbox[0]
    assert recipient == user.email
    assert "https://app.example.com/reset-password#token=" in text
    token = text.split("#token=")[1].split()[0]
    assert token not in known.text and token not in caplog.text
    assert sha256(token.encode()).hexdigest() == user.reset_token_hash
    assert users.check_credentials(user, USER_PASSWORD) is user


def test_reset_is_single_use_and_signs_out_every_device(
    db, client, client_with_session, user, outbox, save
):
    phone, other = client_with_session(db), client_with_session(db)
    save(make_user(Role.OPERATIONS, 2))
    sign_in(client, Role.ANALYST)
    sign_in(phone, Role.ANALYST)
    sign_in(other, Role.OPERATIONS)
    token = first_token(client, user, outbox)
    assert reset(client, token, "short").status_code == 422
    assert phone.get("/auth/me").status_code == 200
    done = reset(client, token)
    assert done.status_code == 204 and not done.content
    assert user.reset_token_hash is None and user.reset_expires_at is None
    assert len(outbox) == 2
    assert NEW not in outbox[1][3] and token not in outbox[1][3]
    assert client.get("/auth/me").status_code == phone.get("/auth/me").status_code == 401
    assert other.get("/auth/me").status_code == 200
    assert reset(client, token).status_code == 400
    for password, expected in [(USER_PASSWORD, 401), (NEW, 200)]:
        result = client.post("/auth/login", json={"email": user.email, "password": password})
        assert result.status_code == expected


@pytest.mark.parametrize("locked", [True, False])
def test_locked_or_disabled_users_cannot_request_or_use_a_link(
    client, user, db, outbox, monkeypatch, locked
):
    token = first_token(client, user, outbox)
    if locked:
        monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", [user.email])
    else:
        user.is_active = False
    user.reset_expires_at -= timedelta(minutes=5)
    db.commit()
    assert reset(client, token).status_code == 400
    assert request_link(client, user.email).json() == request_link(client, "no@example.com").json()
    assert len(outbox) == 1


def test_expired_and_replaced_links_are_rejected(db, user, client, outbox):
    now = datetime.now(UTC)
    _, expired = password_recovery.issue_link(db, user.email, now - timedelta(minutes=31))
    assert reset(client, expired).status_code == 400
    _, older = password_recovery.issue_link(db, user.email, now - timedelta(minutes=3))
    _, latest = password_recovery.issue_link(db, user.email, now)
    assert reset(client, older).json() == reset(client, "unrecognised").json()
    assert reset(client, latest).status_code == 204


def test_signed_in_password_change_cancels_reset_link(client, user, outbox):
    sign_in(client, Role.ANALYST)
    token = first_token(client, user, outbox)
    change = client.post(
        "/auth/password", json={"current_password": USER_PASSWORD, "new_password": NEW}
    )
    assert change.status_code == 204
    assert reset(client, token).status_code == 400
    assert client.get("/auth/me").status_code == 200


def test_recovery_throttles_are_independent_of_login(client, user, outbox, monkeypatch):
    monkeypatch.setattr(auth, "_recovery_limiter", LoginLimiter(max_failures=1))
    token = first_token(client, user, outbox)
    limited = request_link(client, "different@example.com")
    assert limited.status_code == 429 and int(limited.headers["Retry-After"]) > 0
    assert reset(client, "invalid").status_code == 400
    assert reset(client, token).status_code == 429
    sign_in(client, Role.ANALYST)


def test_email_limit_does_not_disclose_the_account(client, user, outbox, monkeypatch):
    monkeypatch.setattr(auth, "_email_limiter", LoginLimiter(max_failures=1))
    sent = first_token(client, user, outbox)
    assert reset(client, sent).status_code == 204
    assert request_link(client, user.email.upper()).status_code == 202
    assert len(outbox) == 2


def test_disabled_mail_and_invalid_input_do_not_expose_details(client, user, outbox, monkeypatch):
    monkeypatch.setattr(auth, "mail_settings", lambda: None)
    assert request_link(client, user.email).status_code == 503
    assert outbox == []
    response = reset(client, "sample-token", NEW * 60)
    assert response.status_code == 422
    assert NEW not in response.text and "sample-token" not in response.text
