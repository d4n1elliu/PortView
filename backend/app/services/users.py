from datetime import UTC, datetime
from functools import cache

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import PASSWORD_LOCKED_EMAILS
from app.domain.demo_accounts import DEMO_ACCOUNTS
from app.models import User
from app.modules.passkeys.repository import clear_challenges
from app.services.passwords import hash_password, verify_password
from app.services.user_sessions import end_user_sessions


def find_by_email(db: Session, email: str, *, for_update: bool = False) -> User | None:
    statement = select(User).where(User.email == email.strip().lower())
    if for_update:
        # Refresh cached credentials after waiting for a concurrent password change.
        statement = statement.with_for_update().execution_options(populate_existing=True)
    return db.scalar(statement)


def check_credentials(user: User | None, password: str) -> User | None:
    # Keep the cost of verification similar for unknown addresses.
    password_hash = user.password_hash if user else _placeholder_hash()
    password_matches = verify_password(password, password_hash)

    if user is None or not password_matches or not user.is_active:
        return None
    return user


@cache
def _placeholder_hash() -> str:
    return hash_password("a password that no account has")


def set_password(
    db: Session, user: User, password: str, *, keep_session_id: str | None = None
) -> int:
    """The caller commits this change and its security event together."""
    user.password_hash = hash_password(password)
    user.reset_token_hash = None
    user.reset_expires_at = None
    clear_challenges(db, user.id)
    return end_user_sessions(db, user.id, datetime.now(UTC), keep_session_id)


def password_is_locked(user: User) -> bool:
    return user.email in PASSWORD_LOCKED_EMAILS


def reserved_email(email: str) -> bool:
    return email in PASSWORD_LOCKED_EMAILS or any(
        email == account["email"] for account in DEMO_ACCOUNTS
    )


def is_personal_account(user: User) -> bool:
    return not reserved_email(user.email)
