from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Passkey, PasskeyChallenge, RecoveryCode, User


def for_user(db: Session, user_id: int) -> list[Passkey]:
    return list(
        db.scalars(
            select(Passkey)
            .where(Passkey.user_id == user_id)
            .order_by(Passkey.created_at, Passkey.reference)
        )
    )


def insert_key(db: Session, **values) -> bool:
    return (
        db.scalar(
            insert(Passkey)
            .values(**values)
            .on_conflict_do_nothing(index_elements=[Passkey.credential_id])
            .returning(Passkey.reference)
        )
        is not None
    )


def lock_login_account(db: Session, challenge_id: UUID) -> User | None:
    owner = (
        select(PasskeyChallenge.user_id)
        .where(PasskeyChallenge.id == challenge_id, PasskeyChallenge.purpose == "login")
        .scalar_subquery()
    )
    return db.scalar(
        select(User)
        .where(User.id == owner, User.is_active)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


def save_challenge(db: Session, pending: PasskeyChallenge) -> UUID:
    account = PasskeyChallenge.user_id == pending.user_id
    if pending.session_id is None:
        # Leave room for concurrent sign-ins without accumulating abandoned requests.
        older = (
            select(PasskeyChallenge.id)
            .where(account, PasskeyChallenge.session_id.is_(None))
            .order_by(PasskeyChallenge.expires_at.desc(), PasskeyChallenge.id)
            .offset(4)
        )
        superseded = PasskeyChallenge.id.in_(older)
    else:
        superseded = PasskeyChallenge.session_id == pending.session_id
    db.execute(
        delete(PasskeyChallenge).where(
            account, or_(superseded, PasskeyChallenge.expires_at <= datetime.now(UTC))
        )
    )
    db.add(pending)
    db.commit()
    return pending.id


def consume(
    db: Session, challenge_id: UUID, user_id: int, session_id: str | None, purposes: tuple[str, ...]
) -> PasskeyChallenge | None:
    return db.scalar(
        delete(PasskeyChallenge)
        .where(
            PasskeyChallenge.id == challenge_id,
            PasskeyChallenge.user_id == user_id,
            PasskeyChallenge.session_id == session_id,
            PasskeyChallenge.purpose.in_(purposes),
            PasskeyChallenge.expires_at > datetime.now(UTC),
        )
        .returning(PasskeyChallenge)
    )


def clear_challenges(db: Session, user_id: int) -> None:
    db.execute(delete(PasskeyChallenge).where(PasskeyChallenge.user_id == user_id))


def count_codes(db: Session, user_id: int) -> int:
    return db.scalar(select(func.count()).where(RecoveryCode.user_id == user_id))


def use_code(db: Session, user_id: int, digest: bytes) -> bool:
    return (
        db.scalar(
            delete(RecoveryCode)
            .where(RecoveryCode.user_id == user_id, RecoveryCode.digest == digest)
            .returning(RecoveryCode.user_id)
        )
        is not None
    )


def clear_codes(db: Session, user_id: int) -> None:
    db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user_id))
