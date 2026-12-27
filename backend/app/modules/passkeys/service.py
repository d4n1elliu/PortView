import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy.orm import Session

from app.models import (
    ActivityKind,
    AuthMethod,
    Passkey,
    PasskeyChallenge,
    RecoveryCode,
    User,
    UserSession,
)
from app.modules.passkeys import ceremony, repository
from app.modules.passkeys.schemas import (
    BeginChange,
    PasskeyChange,
    PasskeyOverview,
    RegisterPasskey,
    RegistrationChallenge,
    VerificationChallenge,
    VerifyFactor,
)
from app.modules.security_activity import service as activity
from app.services import user_sessions, users

CHALLENGE_LIFETIME = timedelta(minutes=5)
CODE_COUNT = 8
MAX_PASSKEYS = 10


class InvalidFactor(Exception):
    pass


class ChallengeExpired(Exception):
    pass


class ChangeConflict(Exception):
    pass


class SiteUnavailable(Exception):
    pass


def overview(db: Session, user: User) -> PasskeyOverview:
    allowed = users.is_personal_account(user)
    return PasskeyOverview(
        can_manage=allowed,
        passkeys=repository.for_user(db, user.id) if allowed else [],
        recovery_codes_remaining=repository.count_codes(db, user.id) if allowed else 0,
    )


def _site() -> ceremony.Site:
    site = ceremony.configured_site()
    if site is None:
        raise SiteUnavailable
    return site


def _digest(code: str) -> bytes:
    normalised = code.strip().replace("-", "").replace(" ", "").upper()
    return hashlib.sha256(normalised.encode()).digest()


def _issue_code(db: Session, user_id: int) -> str:
    value = secrets.token_hex(16).upper()
    db.add(RecoveryCode(user_id=user_id, digest=_digest(value)))
    return "-".join(value[i : i + 8] for i in range(0, len(value), 8))


def _replace_codes(db: Session, user_id: int) -> list[str]:
    repository.clear_codes(db, user_id)
    return [_issue_code(db, user_id) for _ in range(CODE_COUNT)]


def _begin(
    db: Session,
    user: User,
    keys: list[Passkey],
    purpose: str,
    session_id: str | None = None,
    target: UUID | None = None,
) -> VerificationChallenge | RegistrationChallenge:
    pending = PasskeyChallenge(
        user_id=user.id,
        session_id=session_id,
        purpose=purpose,
        target=target,
        challenge=secrets.token_bytes(32),
        expires_at=datetime.now(UTC) + CHALLENGE_LIFETIME,
    )
    options = ceremony.options(
        _site(), user, keys, pending.challenge, register=purpose == "register"
    )
    reference = repository.save_challenge(db, pending)
    if purpose == "register":
        return RegistrationChallenge(challenge_id=reference, registration_options=options)
    return VerificationChallenge(challenge_id=reference, authentication_options=options)


def begin_login(db: Session, user: User) -> VerificationChallenge | None:
    keys = repository.for_user(db, user.id)
    if not keys:
        return None
    return _begin(db, user, keys, "login")


def begin_change(
    db: Session, session: UserSession, change: BeginChange
) -> VerificationChallenge | RegistrationChallenge:
    user = session.user
    if users.check_credentials(user, change.current_password) is None:
        raise InvalidFactor("The current password is incorrect.")
    keys = repository.for_user(db, user.id)
    if change.action == "add":
        if len(keys) >= MAX_PASSKEYS:
            raise ChangeConflict("Remove a passkey before adding another.")
        if not keys:
            return _begin(db, user, keys, "register", session.id)
    elif not keys:
        raise ChangeConflict("Two-factor authentication is already off.")
    elif change.action == "remove":
        if not any(key.reference == change.reference for key in keys):
            raise ChangeConflict("That passkey is no longer available.")
        if len(keys) == 1:
            raise ChangeConflict("Add another passkey or turn off two-factor authentication.")
    return _begin(db, user, keys, change.action, session.id, change.reference)


def _verify(
    db: Session,
    user: User,
    keys: list[Passkey],
    pending: PasskeyChallenge,
    proof: VerifyFactor,
    *,
    login_client: str | None = None,
) -> None:
    if proof.credential is not None:
        key = ceremony.authenticate(_site(), pending.challenge, user, keys, proof.credential)
        if key is not None:
            key.last_used_at = datetime.now(UTC)
            return
    elif (
        proof.recovery_code is not None
        and pending.purpose in {"login", "disable", "regenerate"}
        and keys
        and repository.use_code(db, user.id, _digest(proof.recovery_code))
    ):
        return
    # A failed verification also spends this challenge.
    if login_client is not None:
        activity.record(db, user, ActivityKind.SIGN_IN_FAILED, login_client, method=proof.method)
    db.commit()
    raise InvalidFactor("Verification failed. Start again with your password.")


def verify_login(db: Session, proof: VerifyFactor, client_label: str) -> tuple[User, str | None]:
    user = repository.lock_login_account(db, proof.challenge_id)
    if user is None:
        raise ChallengeExpired
    pending = repository.consume(db, proof.challenge_id, user.id, None, ("login",))
    if pending is None:
        raise ChallengeExpired
    _verify(db, user, repository.for_user(db, user.id), pending, proof, login_client=client_label)
    # Session creation commits both code replacement and challenge consumption.
    replacement = _issue_code(db, user.id) if proof.recovery_code is not None else None
    return user, replacement


def _finish_change(
    db: Session, session: UserSession, kind: ActivityKind, method: AuthMethod | None = None
) -> None:
    repository.clear_challenges(db, session.user_id)
    ended = user_sessions.end_user_sessions(db, session.user_id, datetime.now(UTC), session.id)
    activity.record(
        db, session.user, kind, session.client_label, method=method, sessions_ended=ended
    )
    db.commit()


def verify_change(
    db: Session, session: UserSession, proof: VerifyFactor
) -> tuple[str, RegistrationChallenge | PasskeyChange]:
    user = session.user
    pending = repository.consume(
        db, proof.challenge_id, user.id, session.id, ("add", "remove", "disable", "regenerate")
    )
    if pending is None:
        raise ChallengeExpired
    keys = repository.for_user(db, user.id)
    _verify(db, user, keys, pending, proof)
    action = pending.purpose
    if action == "add":
        return action, _begin(db, user, keys, "register", session.id)

    codes = []
    if action == "disable":
        kind = ActivityKind.TWO_FACTOR_DISABLED
        for key in keys:
            db.delete(key)
        repository.clear_codes(db, user.id)
    elif action == "remove":
        kind = ActivityKind.PASSKEY_REMOVED
        target = next((key for key in keys if key.reference == pending.target), None)
        if target is None or len(keys) < 2:
            raise ChangeConflict("Refresh the page to check your current passkeys.")
        db.delete(target)
    else:
        kind = ActivityKind.RECOVERY_CODES_REPLACED
        codes = _replace_codes(db, user.id)
    _finish_change(db, session, kind, proof.method)
    return action, PasskeyChange(recovery_codes=codes)


def register(db: Session, session: UserSession, data: RegisterPasskey) -> PasskeyChange:
    user = session.user
    pending = repository.consume(db, data.challenge_id, user.id, session.id, ("register",))
    if pending is None:
        raise ChallengeExpired
    verified = ceremony.register(_site(), pending.challenge, data.credential)
    if verified is None:
        db.commit()
        raise InvalidFactor("PortView could not verify the new passkey. Start again.")
    credential_id, public_key, sign_count = verified
    first = not repository.for_user(db, user.id)
    if not repository.insert_key(
        db,
        user_id=user.id,
        label=data.label,
        credential_id=credential_id,
        public_key=public_key,
        sign_count=sign_count,
    ):
        db.commit()
        raise ChangeConflict("This passkey is already registered. Try another device.")
    codes = _replace_codes(db, user.id) if first else []
    _finish_change(db, session, ActivityKind.PASSKEY_ADDED)
    return PasskeyChange(recovery_codes=codes)
