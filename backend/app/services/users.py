"""Find users and check their passwords."""

from datetime import UTC, datetime
from functools import cache

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import PASSWORD_LOCKED_EMAILS
from app.models import User
from app.services.passwords import hash_password, verify_password
from app.services.user_sessions import end_user_sessions


def find_by_email(db: Session, email: str, *, for_update: bool = False) -> User | None:
    """Return the user with this email, ignoring capital letters and outer spaces."""
    statement = select(User).where(User.email == email.strip().lower())
    if for_update:
        # Serialise sign-ins and password changes, refreshing any cached user.
        statement = statement.with_for_update().execution_options(populate_existing=True)
    return db.scalar(statement)


def check_credentials(user: User | None, password: str) -> User | None:
    """Return the user if the password is right and the account is active.

    Uses no database. Pass None when no user has the email that was entered.
    """
    # The password is checked even when there is no user, so the time taken
    # does not show whether an email exists.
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
) -> None:
    """Commit the password, link invalidation and session changes together."""
    user.password_hash = hash_password(password)
    user.reset_token_hash = None
    user.reset_expires_at = None
    end_user_sessions(db, user.id, datetime.now(UTC), keep_session_id)
    db.commit()


def password_is_locked(user: User) -> bool:
    return user.email in PASSWORD_LOCKED_EMAILS
