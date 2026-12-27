import secrets
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app.models import ActivityKind, AuthMethod, Role, SecurityEvent
from app.modules.security_activity import service
from app.routes.auth import BROWSER_COOKIE
from app.routes.dependencies import SESSION_COOKIE
from app.services import mail, password_recovery, users
from factories import USER_PASSWORD, make_user

HISTORY = "/auth/security-activity"
AGENT = "Mozilla/5.0 (Macintosh; private detail) Chrome/128.0"
LABEL = "Chrome on macOS"


@pytest.fixture
def owner(save):
    user = make_user()
    user.email = "member@example.org"
    return save(user)


@pytest.fixture
def client(client_with_session, db):
    browser = client_with_session(db)
    browser.headers["User-Agent"] = AGENT
    return browser


@pytest.fixture
def outbox(configured_mail, monkeypatch):
    messages = []

    def capture(settings, recipient, subject, text, **kwargs):
        messages.append((recipient, subject, text))
        return True

    monkeypatch.setattr(mail, "send", capture)
    return messages


def sign_in(client, user, password=USER_PASSWORD):
    return client.post("/auth/login", json={"email": user.email, "password": password})


def events(client, **params):
    response = client.get(HISTORY, params=params)
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    return response.json()["items"]


def test_history_requires_a_session_and_excludes_private_fields(
    client,
    owner,
    db,
    outbox,
    app_events,
):
    assert client.get(HISTORY).status_code == 401
    wrong = uuid4().hex
    failed = sign_in(client, owner, wrong)
    unknown = sign_in(client, make_user(Role.OPERATIONS), wrong)
    assert failed.status_code == unknown.status_code == 401
    assert failed.json() == unknown.json()
    assert not outbox and not client.cookies
    assert sign_in(client, owner).status_code == 200
    successful, rejected = events(client)
    assert successful["kind"] == "signed_in" and successful["new_browser"]
    assert rejected["kind"] == "sign_in_failed" and not rejected["new_browser"]
    assert set(successful) == {
        "id",
        "created_at",
        "kind",
        "method",
        "client_label",
        "sessions_ended",
        "new_browser",
    }
    assert rejected["client_label"] == successful["client_label"] == LABEL
    assert rejected["method"] == successful["method"] == "password"
    assert len(outbox) == 1 and outbox[0][0] == owner.email
    assert LABEL in outbox[0][2] and "unfamiliar browser" in outbox[0][2]
    marker = client.cookies[BROWSER_COOKIE]
    stored = db.scalar(select(SecurityEvent).where(SecurityEvent.kind == ActivityKind.SIGNED_IN))
    assert len(stored.browser_digest) == 32 and stored.browser_digest != marker.encode()
    public = str([successful, rejected, outbox, app_events()])
    for value in (
        wrong,
        USER_PASSWORD,
        owner.password_hash,
        AGENT,
        marker,
        stored.browser_digest.hex(),
        client.cookies[SESSION_COOKIE],
    ):
        assert value not in public


def test_alerts_follow_the_browser_marker_and_never_replace_authentication(
    client,
    owner,
    db,
    client_with_session,
    outbox,
):
    first = sign_in(client, owner)
    cookie = next(
        h for h in first.headers.get_list("set-cookie") if h.startswith(BROWSER_COOKIE + "=")
    )
    assert "HttpOnly" in cookie and "Max-Age=7776000" in cookie and "SameSite=lax" in cookie
    marker = client.cookies[BROWSER_COOKIE]
    assert client.post("/auth/logout").status_code == 204
    assert client.cookies[BROWSER_COOKIE] == marker
    assert client.get(HISTORY).status_code == 401
    assert sign_in(client, owner).status_code == 200
    assert not events(client)[0]["new_browser"]
    assert len(outbox) == 1
    other = client_with_session(db)
    other.headers["User-Agent"] = AGENT
    assert sign_in(other, owner).status_code == 200
    assert other.cookies[BROWSER_COOKIE] != marker
    assert events(other)[0]["new_browser"] and len(outbox) == 2
    other.cookies.clear()
    other.cookies.set(BROWSER_COOKIE, "invalid", domain="testserver.local", path="/")
    assert sign_in(other, owner).status_code == 200
    assert other.cookies[BROWSER_COOKIE] != "invalid" and len(outbox) == 3


def test_activity_and_recognition_are_scoped_to_the_signed_in_account(
    client,
    owner,
    save,
    outbox,
):
    second = make_user(Role.OPERATIONS, user_id=2)
    second.email = "other@example.org"
    save(second)
    sign_in(client, owner)
    first_id = events(client)[0]["id"]
    client.post("/auth/logout")
    sign_in(client, second)
    assert [message[0] for message in outbox] == [owner.email, second.email]
    (event,) = events(client, user_id=owner.id)
    assert event["id"] != first_id and event["new_browser"]
    assert not events(client, category="sessions")
    assert client.get(HISTORY, params={"category": "unsupported"}).status_code == 422
    assert client.get(HISTORY, params={"offset": -1}).status_code == 422
    assert client.get(HISTORY, params={"limit": 0}).status_code == 422


@pytest.mark.parametrize("shared", ["demo", "locked"])
def test_shared_accounts_do_not_collect_or_reveal_activity(
    db,
    client,
    save,
    monkeypatch,
    shared,
    outbox,
):
    user = make_user()
    if shared == "locked":
        user.email = "shared@example.org"
        monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", [user.email])
    save(user)
    sign_in(client, user, uuid4().hex)
    assert sign_in(client, user).status_code == 200
    assert not client.get(HISTORY).json()["available"]
    assert not events(client) and not outbox and BROWSER_COOKIE not in client.cookies
    client.post("/auth/logout")
    assert db.scalar(select(SecurityEvent)) is None


def test_expiry_hides_and_purges_old_rows_even_for_inactive_accounts(
    client,
    owner,
    db,
    save,
    outbox,
    monkeypatch,
):
    sign_in(client, owner)
    first = db.scalar(select(SecurityEvent))
    marker = client.cookies[BROWSER_COOKIE]
    cutoff = datetime.now(UTC) - service.RETENTION
    first.created_at = cutoff
    dormant = save(make_user(Role.OPERATIONS, user_id=2, is_active=False))
    save(
        SecurityEvent(
            user_id=dormant.id,
            created_at=cutoff - timedelta(days=10),
            kind=ActivityKind.SIGNED_OUT,
            client_label=LABEL,
        )
    )
    assert not events(client)
    assert sign_in(client, owner).status_code == 200
    assert marker != client.cookies[BROWSER_COOKIE] and len(outbox) == 2
    monkeypatch.setattr(
        service,
        "SessionLocal",
        sessionmaker(bind=db.connection(), join_transaction_mode="create_savepoint"),
    )
    service.purge()
    assert db.scalar(select(func.count()).select_from(SecurityEvent)) == 1
    assert events(client)[0]["kind"] == "signed_in"


def test_filtered_pages_are_stable_with_equal_timestamps(client, owner, save):
    sign_in(client, owner)
    when = datetime.now(UTC) - timedelta(days=1)
    ids = sorted(uuid4() for _ in range(5))
    for event_id in ids:
        save(
            SecurityEvent(
                id=event_id,
                user_id=owner.id,
                kind=ActivityKind.SIGN_IN_FAILED,
                method=AuthMethod.PASSKEY,
                client_label=LABEL,
                created_at=when,
            )
        )
    found = []
    for offset in (0, 2, 4):
        page = client.get(
            HISTORY,
            params={
                "category": "failed_sign_ins",
                "offset": offset,
                "limit": 2,
            },
        ).json()
        assert page["total"] == 5 and page["limit"] == 2 and page["offset"] == offset
        found.extend(event["id"] for event in page["items"])
    assert found == [str(value) for value in reversed(ids)]
    assert len(events(client, category="sign_ins")) == 1
    assert not events(client, offset=100)


def test_session_activity_reports_real_revocations_without_session_identifiers(
    db,
    client,
    owner,
    client_with_session,
):
    sign_in(client, owner)
    for _ in range(3):
        assert sign_in(client_with_session(db), owner).status_code == 200
    path = "/auth/sessions/others"
    reference = client.get("/auth/sessions").json()["others"][0]["reference"]
    assert client.delete(f"{path}/{reference}").status_code == 204
    assert client.delete(f"{path}/{reference}").status_code == 404
    assert client.delete(path).status_code == 204
    assert client.delete(path).status_code == 204
    client.post("/auth/logout")
    sign_in(client, owner)
    rows = events(client, category="sessions")
    assert [(row["kind"], row["sessions_ended"]) for row in rows] == [
        ("signed_out", 0),
        ("sessions_revoked", 2),
        ("sessions_revoked", 1),
    ]
    assert reference not in str(rows)


def test_password_changes_and_resets_clear_browser_recognition(
    db,
    client,
    owner,
    client_with_session,
    outbox,
):
    sign_in(client, owner)
    sign_in(client_with_session(db), owner)
    outbox.clear()
    next_password = secrets.token_urlsafe(24)
    assert (
        client.post(
            "/auth/password",
            json={
                "current_password": USER_PASSWORD,
                "new_password": next_password,
            },
        ).status_code
        == 204
    )
    (changed,) = events(client, category="passwords")
    assert (changed["kind"], changed["sessions_ended"]) == ("password_changed", 1)
    assert sign_in(client, owner, next_password).status_code == 200
    assert len(outbox) == 1 and events(client)[0]["new_browser"]
    _, token = password_recovery.issue_link(db, owner.email, datetime.now(UTC))
    updated = secrets.token_urlsafe(24)
    assert (
        client.post(
            "/auth/reset-password",
            json={
                "token": token,
                "new_password": updated,
            },
        ).status_code
        == 204
    )
    assert client.get(HISTORY).status_code == 401
    assert sign_in(client, owner, updated).status_code == 200
    assert events(client)[0]["new_browser"]
    reset, previous = events(client, category="passwords")
    assert reset["kind"] == "password_reset" and reset["client_label"] == LABEL
    assert reset["sessions_ended"] == 2 and previous == changed
    for value in (token, next_password, updated):
        assert value not in str(events(client)) + str(outbox)
