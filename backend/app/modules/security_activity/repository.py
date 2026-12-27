from datetime import datetime

from sqlalchemy import delete, exists, func, or_, select, update
from sqlalchemy.orm import Session

from app.models import ActivityKind, AuthMethod, SecurityEvent
from app.modules.security_activity.schemas import ActivityFilter


def history(
    db: Session,
    user_id: int,
    since: datetime,
    category: ActivityFilter | None,
    limit: int,
    offset: int,
) -> tuple[list[SecurityEvent], int]:
    where = [SecurityEvent.user_id == user_id, SecurityEvent.created_at > since]
    kind = SecurityEvent.kind
    if category == ActivityFilter.SIGN_INS:
        where.append(kind == ActivityKind.SIGNED_IN)
    elif category == ActivityFilter.FAILED_SIGN_INS:
        where.append(kind == ActivityKind.SIGN_IN_FAILED)
    elif category == ActivityFilter.PASSWORDS:
        where.append(kind.in_([ActivityKind.PASSWORD_CHANGED, ActivityKind.PASSWORD_RESET]))
    elif category == ActivityFilter.PASSKEYS:
        where.append(
            kind.in_(
                [
                    ActivityKind.PASSKEY_ADDED,
                    ActivityKind.PASSKEY_REMOVED,
                    ActivityKind.TWO_FACTOR_DISABLED,
                ]
            )
        )
    elif category == ActivityFilter.RECOVERY_CODES:
        where.append(
            or_(
                kind == ActivityKind.RECOVERY_CODES_REPLACED,
                SecurityEvent.method == AuthMethod.RECOVERY_CODE,
            )
        )
    elif category == ActivityFilter.SESSIONS:
        where.append(or_(kind == ActivityKind.SIGNED_OUT, SecurityEvent.sessions_ended > 0))

    total = db.scalar(select(func.count()).select_from(SecurityEvent).where(*where))
    if offset >= total:
        return [], total
    query = (
        select(SecurityEvent)
        .where(*where)
        .order_by(SecurityEvent.created_at.desc(), SecurityEvent.id.desc())
        .offset(offset)
        .limit(limit)
    )
    return list(db.scalars(query)), total


def recognises(db: Session, user_id: int, digest: bytes, since: datetime) -> bool:
    return db.scalar(
        select(
            exists().where(
                SecurityEvent.user_id == user_id,
                SecurityEvent.browser_digest == digest,
                SecurityEvent.created_at > since,
                SecurityEvent.kind == ActivityKind.SIGNED_IN,
            )
        )
    )


def forget_browsers(db: Session, user_id: int) -> None:
    db.execute(
        update(SecurityEvent)
        .where(SecurityEvent.user_id == user_id, SecurityEvent.browser_digest.is_not(None))
        .values(browser_digest=None)
    )


def purge_expired(db: Session, cutoff: datetime) -> None:
    db.execute(delete(SecurityEvent).where(SecurityEvent.created_at <= cutoff))
