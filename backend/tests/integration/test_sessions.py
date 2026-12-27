from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.models import Role, UserSession
from app.routes.dependencies import SESSION_COOKIE
from app.services.tokens import create_token, read_token
from app.services.user_sessions import revoke_other_sessions, start_session
from factories import USER_PASSWORD, make_user, sign_in

NEW_PASSWORD = "a new test password"


@pytest.fixture
def user(save):
    return save(make_user(Role.ANALYST))


@pytest.fixture
def signed_in(db, user, client_with_session):
    def new_client():
        client = client_with_session(db)
        sign_in(client, Role.ANALYST)
        return client

    return new_client


def is_signed_in(client) -> bool:
    return client.get("/auth/me").status_code == 200


def session_of(db, client):
    return db.get(UserSession, read_token(client.cookies[SESSION_COOKIE]))


def log_in(client, password: str):
    return client.post("/auth/login", json={"email": "analyst@example.com", "password": password})


def test_sign_ins_keep_separate_references_and_coarse_browser_labels(db, user, client_with_session):
    client = client_with_session(db)
    client.headers["user-agent"] = "(Macintosh; private detail) Version/18.0 Safari/605"
    references = set()
    for _ in range(2):
        assert log_in(client, USER_PASSWORD).status_code == 200
        session_id = read_token(client.cookies[SESSION_COOKIE])
        session = db.get(UserSession, session_id)
        assert session.client_label == "Safari on macOS"
        assert session.reference is not None
        assert str(session.reference) != session_id
        assert session_id not in repr(session)
        references.add(session.reference)
    assert len(references) == 2


def test_a_copied_cookie_stops_working_after_sign_out(signed_in):
    client = signed_in()
    copied = client.cookies[SESSION_COOKIE]

    client.post("/auth/logout")
    client.cookies.set(SESSION_COOKIE, copied)

    assert not is_signed_in(client)


def test_signing_out_leaves_the_other_sessions_of_the_user(signed_in):
    laptop, phone = signed_in(), signed_in()

    laptop.post("/auth/logout")

    assert is_signed_in(phone)


def test_a_session_past_its_end_is_refused_even_with_a_fresh_token(db, user, client_with_session):
    now = datetime.now(UTC)
    old_session = start_session(db, user, now - timedelta(days=2))
    client = client_with_session(db)
    client.cookies.set(SESSION_COOKIE, create_token(old_session.id, now))

    assert not is_signed_in(client)


def test_changing_the_password_signs_out_everywhere_else(signed_in):
    laptop, phone = signed_in(), signed_in()

    response = laptop.post(
        "/auth/password", json={"current_password": USER_PASSWORD, "new_password": NEW_PASSWORD}
    )

    assert response.status_code == 204
    assert is_signed_in(laptop)
    assert not is_signed_in(phone)
    assert log_in(phone, USER_PASSWORD).status_code == 401
    assert log_in(phone, NEW_PASSWORD).status_code == 200


def test_signing_in_clears_out_the_sessions_that_have_expired(db, user, signed_in):
    start_session(db, user, datetime.now(UTC) - timedelta(days=2))

    signed_in()

    assert db.scalar(select(func.count()).select_from(UserSession)) == 1


def test_overview_is_private_and_only_lists_other_active_sign_ins_newest_first(
    db, save, user, signed_in
):
    laptop = signed_in()
    current = session_of(db, laptop)
    now = datetime.now(UTC)
    another_user = save(make_user(Role.OPERATIONS, user_id=2))
    start_session(db, another_user, now)
    older = start_session(db, user, now - timedelta(hours=2), user_agent="Firefox/123")
    newer = start_session(db, user, now - timedelta(hours=1), user_agent="Chrome/131")
    ended = signed_in()
    ended.post("/auth/logout")
    start_session(db, user, now - timedelta(days=2))

    response = laptop.get("/auth/sessions")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    overview = response.json()
    assert overview["can_manage"] is True
    assert set(overview["current"]) == {"client_label", "created_at", "expires_at"}
    assert datetime.fromisoformat(overview["current"]["created_at"]) == current.created_at
    assert datetime.fromisoformat(overview["current"]["expires_at"]) == current.expires_at
    assert [row["reference"] for row in overview["others"]] == [
        str(newer.reference),
        str(older.reference),
    ]
    assert [row["client_label"] for row in overview["others"]] == ["Chrome", "Firefox"]
    for row in overview["others"]:
        assert set(row) == {"client_label", "created_at", "expires_at", "reference"}
    for session in db.scalars(select(UserSession)):
        assert session.id not in response.text


def test_revoking_one_session_leaves_the_rest_signed_in(db, signed_in):
    laptop, phone, tablet = signed_in(), signed_in(), signed_in()
    reference = session_of(db, phone).reference

    response = laptop.delete(f"/auth/sessions/others/{reference}")

    assert response.status_code == 204
    assert "set-cookie" not in response.headers
    assert phone.get("/auth/sessions").status_code == 401
    assert not is_signed_in(phone)
    assert is_signed_in(laptop)
    assert is_signed_in(tablet)
    assert laptop.delete(f"/auth/sessions/others/{reference}").status_code == 404
    assert len(laptop.get("/auth/sessions").json()["others"]) == 1


def test_cannot_revoke_current_foreign_expired_or_unknown_sessions(db, save, user, signed_in):
    laptop = signed_in()
    current = session_of(db, laptop)
    now = datetime.now(UTC)
    foreign = start_session(db, save(make_user(Role.OPERATIONS, user_id=2)), now)
    expired = start_session(db, user, now - timedelta(days=2))

    for reference in [current.reference, foreign.reference, expired.reference, uuid4()]:
        response = laptop.delete(f"/auth/sessions/others/{reference}")
        assert response.status_code == 404
        assert response.json() == {"detail": "This session is no longer available."}

    assert laptop.delete("/auth/sessions/others/invalid").status_code == 422
    assert db.scalar(select(func.count()).where(UserSession.ended_at.is_not(None))) == 0


def test_sign_out_elsewhere_is_repeatable_and_scoped_to_the_account(
    db, save, user, signed_in, client_with_session
):
    laptop, phone, tablet = signed_in(), signed_in(), signed_in()
    save(make_user(Role.OPERATIONS, user_id=2))
    other = client_with_session(db)
    sign_in(other, Role.OPERATIONS)
    expired = start_session(db, user, datetime.now(UTC) - timedelta(days=2))

    for _ in range(2):
        assert laptop.delete("/auth/sessions/others").status_code == 204

    assert laptop.get("/auth/sessions").json()["others"] == []
    assert is_signed_in(laptop)
    assert is_signed_in(other)
    assert not is_signed_in(phone)
    assert not is_signed_in(tablet)
    db.refresh(expired)
    assert expired.ended_at is None


def test_locked_account_can_only_see_its_own_sign_in(db, user, signed_in, monkeypatch):
    laptop, phone = signed_in(), signed_in()
    reference = session_of(db, phone).reference
    monkeypatch.setattr("app.services.users.PASSWORD_LOCKED_EMAILS", [user.email])

    overview = laptop.get("/auth/sessions").json()

    assert overview["can_manage"] is False
    assert overview["others"] == []
    assert overview["current"]["created_at"]
    assert laptop.delete(f"/auth/sessions/others/{reference}").status_code == 403
    assert laptop.delete("/auth/sessions/others").status_code == 403
    assert is_signed_in(phone)
    assert laptop.post("/auth/logout").status_code == 204


def test_an_already_authorised_request_cannot_revoke_the_session_that_just_ended_it(db, signed_in):
    laptop, phone = signed_in(), signed_in()
    phone_session = session_of(db, phone)
    assert laptop.delete("/auth/sessions/others").status_code == 204

    assert revoke_other_sessions(db, phone_session, None) is None
    assert is_signed_in(laptop)
