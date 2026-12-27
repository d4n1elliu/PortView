import json
import secrets
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from sqlalchemy import func, select
from webauthn.helpers import bytes_to_base64url as encode
from webauthn.helpers import encode_cbor

from app import config
from app.domain.demo_accounts import DEMO_ACCOUNTS
from app.models import Passkey, PasskeyChallenge, RecoveryCode, Role, SecurityEvent, UserSession
from app.modules.passkeys.service import CODE_COUNT
from app.routes.auth import BROWSER_COOKIE
from app.routes.dependencies import get_current_session
from app.services import mail, password_recovery
from app.services.login_limiter import MAX_FAILURES
from factories import USER_PASSWORD, make_user

ORIGIN = "https://app.example.com"
KEYS = "/auth/passkeys"
LOGIN = "/auth/login"
VERIFY = LOGIN + "/verify"
HISTORY = "/auth/security-activity"


class Authenticator:
    def __init__(self):
        self.key = Ed25519PrivateKey.generate()
        self.raw_id = secrets.token_bytes(32)
        self.counter = 0

    def respond(
        self, challenge, *, origin=ORIGIN, rp="app.example.com", verified=True, cross_origin=False
    ):
        creating = "registration_options" in challenge
        options = challenge["registration_options" if creating else "authentication_options"]
        client = json.dumps(
            {
                "type": "webauthn.create" if creating else "webauthn.get",
                "challenge": options["challenge"],
                "origin": origin,
                "crossOrigin": cross_origin,
            }
        ).encode()
        response = {"clientDataJSON": encode(client)}
        flags = 1 | (4 if verified else 0) | (64 if creating else 0)
        self.counter += 1
        auth = sha256(rp.encode()).digest() + bytes([flags]) + self.counter.to_bytes(4)
        if creating:
            self.handle = options["user"]["id"]
            cose_key = {1: 1, 3: -8, -1: 6, -2: self.key.public_key().public_bytes_raw()}
            auth += bytes(16) + len(self.raw_id).to_bytes(2) + self.raw_id + encode_cbor(cose_key)
            response["attestationObject"] = encode(
                encode_cbor({"fmt": "none", "authData": auth, "attStmt": {}})
            )
        else:
            response.update(
                authenticatorData=encode(auth),
                userHandle=self.handle,
                signature=encode(self.key.sign(auth + sha256(client).digest())),
            )
        return {
            "challenge_id": challenge["challenge_id"],
            "credential": {
                "id": encode(self.raw_id),
                "rawId": encode(self.raw_id),
                "type": "public-key",
                "response": response,
            },
        }


@pytest.fixture
def owner(save):
    user = make_user()
    user.email = "owner@example.org"
    return save(user)


@pytest.fixture
def client(db, client_with_session, owner, monkeypatch):
    monkeypatch.setattr(config, "CORS_ORIGINS", [ORIGIN])
    browser = client_with_session(db)
    assert login(browser, owner).status_code == 200
    return browser


def login(client, user, password=USER_PASSWORD):
    return client.post(LOGIN, json={"email": user.email, "password": password})


def begin(client, action="add", **data):
    return client.post(
        KEYS + "/options", json={"current_password": USER_PASSWORD, "action": action, **data}
    )


def register(client, key, options, label="Laptop"):
    return client.post(KEYS + "/register", json={"label": label, **key.respond(options)})


def using_code(challenge, code):
    return {"challenge_id": challenge["challenge_id"], "recovery_code": code}


@pytest.fixture
def enrolled(client):
    key = Authenticator()
    response = register(client, key, begin(client).json())
    assert response.status_code == 200, response.text
    return key, response.json()["recovery_codes"]


def test_downgrade_protects_enrolled_accounts(db, enrolled):
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("d699a71ee63d")
    with (
        Operations.context(MigrationContext.configure(db.connection())),
        pytest.raises(RuntimeError, match="Cannot downgrade"),
    ):
        revision.module.downgrade()
    assert db.scalar(select(Passkey)).credential_id == enrolled[0].raw_id
    assert db.scalar(select(func.count()).select_from(RecoveryCode)) == CODE_COUNT


def test_enrolment_is_optional_and_ends_older_sessions(db, client, client_with_session, owner):
    other = client_with_session(db)
    assert login(other, owner).json()["email"] == owner.email
    assert begin(client, current_password=uuid4().hex).status_code == 400
    assert not db.scalar(select(PasskeyChallenge))

    challenge = begin(client)
    assert challenge.headers["cache-control"] == "no-store"
    options = challenge.json()["registration_options"]
    assert options["rp"] == {"id": "app.example.com", "name": "PortView"}
    assert options["user"]["id"] == encode(owner.passkey_handle.bytes)
    assert options["authenticatorSelection"]["userVerification"] == "required"
    key = Authenticator()
    data = {"label": "  Laptop  ", **key.respond(challenge.json())}
    assert other.post(KEYS + "/register", json=data).status_code == 410
    response = client.post(KEYS + "/register", json=data)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    codes = response.json()["recovery_codes"]
    assert len(set(codes)) == CODE_COUNT
    assert client.post(KEYS + "/register", json=data).status_code == 410
    assert other.get("/auth/me").status_code == 401
    status = client.get(KEYS)
    assert status.headers["cache-control"] == "no-store"
    assert status.json()["recovery_codes_remaining"] == CODE_COUNT
    saved = status.json()["passkeys"][0]
    assert set(saved) == {"reference", "label", "created_at", "last_used_at"}
    assert saved["label"] == "Laptop" and saved["last_used_at"] is None
    assert encode(key.raw_id) not in status.text
    stored = set(db.scalars(select(RecoveryCode.digest)))
    assert stored == {sha256(code.replace("-", "").encode()).digest() for code in codes}
    assert all(code not in status.text for code in codes)


def test_enrolment_blocks_password_changes_already_in_progress_elsewhere(
    db, client, owner, client_with_session, monkeypatch
):
    other = client_with_session(db)
    assert login(other, owner).status_code == 200
    original = owner.password_hash
    assert register(client, Authenticator(), begin(client).json()).status_code == 200
    revoked = db.scalars(select(UserSession).where(UserSession.ended_at.is_not(None))).one()

    # Simulate a request that passed the session check before enrolment committed.
    monkeypatch.setitem(other.app.dependency_overrides, get_current_session, lambda: revoked)
    response = other.post(
        "/auth/password", json={"current_password": USER_PASSWORD, "new_password": uuid4().hex}
    )
    assert response.status_code == 401
    assert owner.password_hash == original


def test_only_successful_verification_creates_a_session(db, client, owner, enrolled):
    key, _ = enrolled
    client.post("/auth/logout")
    assert login(client, owner, uuid4().hex).status_code == 401
    assert not db.scalar(select(PasskeyChallenge))
    response = login(client, owner)
    assert "set-cookie" not in response.headers and response.headers["cache-control"] == "no-store"
    assert client.get("/auth/me").status_code == 401
    assert db.scalar(select(func.count()).where(UserSession.ended_at.is_(None))) == 0
    challenge = response.json()
    options = challenge["authentication_options"]
    assert options["userVerification"] == "required"
    assert options["allowCredentials"][0]["id"] == encode(key.raw_id)
    proof = key.respond(challenge)
    signed_in = client.post(VERIFY, json=proof)
    assert signed_in.status_code == 200
    assert signed_in.json()["user"]["email"] == owner.email
    assert signed_in.json()["replacement_code"] is None
    assert "httponly" in signed_in.headers["set-cookie"].lower()
    assert client.get("/auth/me").status_code == 200
    saved = db.scalar(select(Passkey))
    assert saved.sign_count == key.counter and saved.last_used_at is not None
    assert client.post(VERIFY, json=proof).status_code == 410
    assert db.scalar(select(func.count()).where(UserSession.ended_at.is_(None))) == 1


@pytest.mark.parametrize(
    "override",
    [
        {"origin": "https://other.example.com"},
        {"verified": False},
        {"rp": "other.example.com"},
        {"cross_origin": True},
    ],
)
def test_registration_checks_the_site_and_user_verification(client, override):
    proof = Authenticator().respond(begin(client).json(), **override)
    result = client.post(KEYS + "/register", json={"label": "Phone", **proof})
    assert result.status_code == 400
    assert client.get(KEYS).json()["passkeys"] == []


@pytest.mark.parametrize(
    "reason",
    ["origin", "unverified", "cross_origin", "rp", "handle", "signature", "counter", "challenge"],
)
def test_rejects_invalid_assertions_and_spends_the_challenge(client, owner, enrolled, reason):
    key, codes = enrolled
    client.post("/auth/logout")
    challenge = login(client, owner).json()
    if reason == "counter":
        key.counter = 0
    options = {
        "origin": {"origin": "https://other.example.com"},
        "rp": {"rp": "other.example.com"},
        "unverified": {"verified": False},
        "cross_origin": {"cross_origin": True},
    }.get(reason, {})
    proof = key.respond(challenge, **options)
    response = proof["credential"]["response"]
    if reason == "handle":
        response["userHandle"] = encode(uuid4().bytes)
    if reason == "signature":
        response["signature"] = encode(secrets.token_bytes(64))
    if reason == "challenge":
        proof = key.respond(login(client, owner).json())
        proof["challenge_id"] = challenge["challenge_id"]
    assert client.post(VERIFY, json=proof).status_code == 400
    assert client.post(VERIFY, json=using_code(challenge, codes[0])).status_code == 410
    assert client.get("/auth/me").status_code == 401


def test_recovery_codes_are_single_use_and_replacement_is_private(
    client, owner, enrolled, configured_mail, monkeypatch, app_events
):
    _, codes = enrolled
    sent = []
    monkeypatch.setattr(mail, "send", lambda *args, **kwargs: sent.append(args))
    client.post("/auth/logout")
    one, two = login(client, owner).json(), login(client, owner).json()
    response = client.post(VERIFY, json=using_code(one, codes[0].lower().replace("-", " ")))
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    replacement = response.json()["replacement_code"]
    assert replacement and replacement not in codes
    assert len(sent) == 1 and sent[0][1] == owner.email
    overview = client.get(KEYS)
    assert overview.json()["recovery_codes_remaining"] == CODE_COUNT
    for code in (codes[0], replacement):
        assert code not in str(sent) + str(app_events()) + overview.text
    client.post("/auth/logout")
    assert client.post(VERIFY, json=using_code(two, codes[0])).status_code == 400
    assert client.get("/auth/me").status_code == 401
    assert (
        client.post(VERIFY, json=using_code(login(client, owner).json(), replacement)).status_code
        == 200
    )


def test_add_and_remove_require_an_existing_passkey_and_cannot_remove_the_last(
    client, owner, enrolled, configured_mail, monkeypatch
):
    first, codes = enrolled
    sent = []
    monkeypatch.setattr(mail, "send", lambda *args, **kwargs: sent.append(args))
    original = client.get(KEYS).json()["passkeys"][0]["reference"]
    assert begin(client, "remove", reference=original).status_code == 409
    assert begin(client, "remove", reference=str(uuid4())).status_code == 409
    assert begin(client, "add", reference=original).status_code == 422
    pending = begin(client).json()
    assert client.post(KEYS + "/verify", json=using_code(pending, codes[0])).status_code == 400
    verified = client.post(KEYS + "/verify", json=first.respond(begin(client).json())).json()
    assert verified["registration_options"]["excludeCredentials"][0]["id"] == encode(first.raw_id)
    assert register(client, first, verified).status_code == 409
    second = Authenticator()
    verified = client.post(KEYS + "/verify", json=first.respond(begin(client).json())).json()
    assert register(client, second, verified, "Phone").json() == {"recovery_codes": []}
    assert len(client.get(KEYS).json()["passkeys"]) == 2
    previous = login(client, owner).json()
    proof = second.respond(begin(client, "remove", reference=original).json())
    assert client.post(KEYS + "/verify", json=proof).status_code == 200
    assert [key["label"] for key in client.get(KEYS).json()["passkeys"]] == ["Phone"]
    assert client.post(VERIFY, json=second.respond(previous)).status_code == 410
    assert client.post(VERIFY, json=first.respond(login(client, owner).json())).status_code == 400
    assert len(sent) == 2
    assert all(args[1] == owner.email for args in sent)
    changes = client.get(HISTORY, params={"category": "passkeys"}).json()["items"]
    assert [row["kind"] for row in changes] == ["passkey_removed", "passkey_added", "passkey_added"]


def test_disabling_requires_fresh_proof_and_invalidates_sessions_and_codes(
    db, client, owner, enrolled, client_with_session, configured_mail, monkeypatch
):
    key, codes = enrolled
    sent = []
    monkeypatch.setattr(mail, "send", lambda *args, **kwargs: sent.append(args))
    other = client_with_session(db)
    assert other.post(VERIFY, json=key.respond(login(other, owner).json())).status_code == 200
    assert len(sent) == 1 and "unfamiliar browser" in sent[0][3]
    sent.clear()
    assert begin(client, "disable", current_password=uuid4().hex).status_code == 400
    challenge = begin(client, "disable").json()
    proof = using_code(challenge, codes[0])
    assert other.post(KEYS + "/verify", json=proof).status_code == 410
    assert client.post(VERIFY, json=proof).status_code == 410
    assert client.post(KEYS + "/verify", json=proof).json() == {"recovery_codes": []}
    assert client.get("/auth/me").status_code == 200
    assert other.get("/auth/me").status_code == 401
    assert db.scalar(select(RecoveryCode)) is None
    assert db.scalar(select(Passkey)) is None
    assert len(sent) == 1 and "turned off" in sent[0][3]
    (event,) = client.get(HISTORY, params={"category": "recovery_codes"}).json()["items"]
    assert event["kind"] == "two_factor_disabled" and event["method"] == "recovery_code"
    assert event["sessions_ended"] == 1
    assert login(other, owner).json()["email"] == owner.email


def test_replacing_codes_invalidates_all_previous_codes(client, owner, enrolled):
    key, codes = enrolled
    proof = key.respond(begin(client, "regenerate").json())
    result = client.post(KEYS + "/verify", json=proof)
    assert result.headers["cache-control"] == "no-store"
    fresh = result.json()["recovery_codes"]
    assert len(set(fresh)) == CODE_COUNT and set(fresh).isdisjoint(codes)
    assert client.post(KEYS + "/verify", json=proof).status_code == 410
    assert (
        client.post(VERIFY, json=using_code(login(client, owner).json(), codes[1])).status_code
        == 400
    )
    proof = using_code(begin(client, "regenerate").json(), fresh[0])
    assert len(client.post(KEYS + "/verify", json=proof).json()["recovery_codes"]) == CODE_COUNT
    latest = client.get(HISTORY).json()["items"][0]
    assert latest["kind"] == "recovery_codes_replaced" and latest["method"] == "recovery_code"


def test_password_reset_cancels_pending_verification_without_disabling_mfa(
    db, client, owner, enrolled
):
    key, codes = enrolled
    pending = login(client, owner).json()
    management = begin(client, "disable").json()
    _, token = password_recovery.issue_link(db, owner.email, datetime.now(UTC))
    updated = uuid4().hex
    assert password_recovery.reset_password(db, token, updated) == owner.email
    assert client.post(VERIFY, json=using_code(pending, codes[0])).status_code == 410
    assert client.post(KEYS + "/verify", json=key.respond(management)).status_code == 401
    assert login(client, owner).status_code == 401
    assert "authentication_options" in login(client, owner, updated).json()
    assert client.get("/auth/me").status_code == 401


def test_pending_registrations_do_not_survive_a_password_change(client):
    pending = begin(client).json()
    response = client.post(
        "/auth/password", json={"current_password": USER_PASSWORD, "new_password": uuid4().hex}
    )
    assert response.status_code == 204
    assert register(client, Authenticator(), pending).status_code == 410


def test_pending_requests_expire_and_never_cross_accounts(
    db, client, owner, enrolled, client_with_session, save
):
    key, codes = enrolled
    other = make_user(Role.OPERATIONS, user_id=2)
    other.email = "second@example.org"
    save(other)
    browser = client_with_session(db)
    login(browser, other)
    assert register(browser, Authenticator(), begin(browser).json()).status_code == 200
    assert (
        browser.post(VERIFY, json=using_code(login(browser, other).json(), codes[0])).status_code
        == 400
    )
    proof = key.respond(login(browser, other).json())
    assert browser.post(VERIFY, json=proof).status_code == 400
    challenge = login(client, owner).json()
    pending = db.get(PasskeyChallenge, UUID(challenge["challenge_id"]))
    pending.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.flush()
    assert client.post(VERIFY, json=using_code(challenge, codes[0])).status_code == 410
    owner.is_active = False
    db.flush()
    assert client.get(KEYS).status_code == 401


def test_account_lock_and_origin_are_checked_again_at_confirmation(client, owner, monkeypatch):
    pending = begin(client).json()
    monkeypatch.setattr("app.services.users.PASSWORD_LOCKED_EMAILS", [owner.email])
    assert not client.get(KEYS).json()["can_manage"]
    assert register(client, Authenticator(), pending).status_code == 403
    assert begin(client).status_code == 403
    assert begin(client, "disable").status_code == 403
    result = client.post(KEYS + "/options", json={}, headers={"Origin": "https://foreign.example"})
    assert result.status_code == 403


def test_invalid_configuration_never_falls_back_to_password_only(
    client, owner, enrolled, monkeypatch
):
    client.post("/auth/logout")
    monkeypatch.setattr(config, "CORS_ORIGINS", ["http://app.example.com"])
    response = login(client, owner)
    assert response.status_code == 503
    assert "set-cookie" not in response.headers


def test_invalid_verifications_share_the_password_rate_limit(client, owner, enrolled):
    client.post("/auth/logout")
    data = {"challenge_id": str(uuid4()), "recovery_code": secrets.token_hex(16)}
    for _ in range(MAX_FAILURES):
        assert client.post(VERIFY, json=data).status_code == 410
    assert client.post(VERIFY, json=data).status_code == 429
    assert login(client, owner).status_code == 429


def test_invalid_input_and_untrusted_headers_do_not_disclose_secrets(client, owner, enrolled):
    _, codes = enrolled
    client.headers["host"] = "other.example.com"
    pending = login(client, owner).json()
    assert pending["authentication_options"]["rpId"] == "app.example.com"
    data = {**using_code(pending, codes[1]), "credential": {"id": uuid4().hex}}
    result = client.post(VERIFY, json=data)
    assert result.status_code == 422
    assert codes[1] not in result.text


@pytest.mark.parametrize("account", DEMO_ACCOUNTS)
def test_shared_demo_accounts_cannot_enrol_even_without_a_lock(
    db, save, client_with_session, account
):
    user = make_user(account["role"])
    user.email = account["email"]
    save(user)
    client = client_with_session(db)
    assert login(client, user).status_code == 200
    assert client.get(KEYS).json() == {
        "can_manage": False,
        "passkeys": [],
        "recovery_codes_remaining": 0,
    }
    assert begin(client).status_code == 403
    assert not db.scalar(select(PasskeyChallenge))


def test_security_activity_requires_a_completed_factor_and_combines_alerts(
    db, client, owner, enrolled, client_with_session, configured_mail, monkeypatch
):
    key, codes = enrolled
    sent = []
    monkeypatch.setattr(mail, "send", lambda *args, **kwargs: sent.append(args[3]))
    browser = client_with_session(db)
    before = db.scalar(select(func.count()).select_from(SecurityEvent))
    challenge = login(browser, owner).json()
    assert db.scalar(select(func.count()).select_from(SecurityEvent)) == before
    assert not sent and BROWSER_COOKIE not in browser.cookies

    invalid = key.respond(challenge, verified=False)
    assert browser.post(VERIFY, json=invalid).status_code == 400
    assert browser.post(VERIFY, json=invalid).status_code == 410
    rejected = using_code(login(browser, owner).json(), uuid4().hex)
    assert browser.post(VERIFY, json=rejected).status_code == 400
    failures = client.get(HISTORY, params={"category": "failed_sign_ins"}).json()["items"]
    assert [row["method"] for row in failures] == ["recovery_code", "passkey"]
    assert not sent and BROWSER_COOKIE not in browser.cookies

    proof = using_code(login(browser, owner).json(), codes[0])
    replacement = browser.post(VERIFY, json=proof).json()["replacement_code"]
    assert len(sent) == 1 and "recovery code" in sent[0] and "unfamiliar browser" in sent[0]
    assert BROWSER_COOKIE in browser.cookies
    assert browser.post("/auth/logout").status_code == 204
    assert browser.get(HISTORY).status_code == 401
    proof = key.respond(login(browser, owner).json())
    assert browser.post(VERIFY, json=proof).status_code == 200
    assert len(sent) == 1
    history = browser.get(HISTORY, params={"category": "sign_ins"})
    assert [(row["method"], row["new_browser"]) for row in history.json()["items"]] == [
        ("passkey", False),
        ("recovery_code", True),
        ("password", True),
    ]
    for value in (codes[0], replacement, encode(key.raw_id), proof["challenge_id"]):
        assert value not in history.text + str(sent)
