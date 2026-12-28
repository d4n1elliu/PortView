from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from math import ceil
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.config import AI_ENABLED, COOKIE_SECURE, SESSION_MINUTES, mail_settings
from app.database import get_db
from app.models import ActivityKind, AuthMethod, User, UserSession
from app.modules.passkeys import service as passkeys
from app.modules.passkeys.schemas import VerificationChallenge, VerifiedLogin, VerifyFactor
from app.modules.security_activity import service as activity
from app.routes.auth_checks import checked_attempt, client_address, notify_sign_in
from app.routes.dependencies import (
    SESSION_COOKIE,
    find_current_session,
    get_current_session,
    get_current_user,
)
from app.schemas.user import (
    CompleteRegistration,
    ForgotPassword,
    LoginRequest,
    PasswordChange,
    PasswordResetAccepted,
    RegistrationRequest,
    ResetPassword,
    SessionOverview,
    UserRead,
)
from app.services import password_recovery, registration
from app.services import user_sessions as user_sessions_service
from app.services import users as users_service
from app.services.login_limiter import LoginLimiter
from app.services.mail import notify_password_changed
from app.services.passwords import password_problem
from app.services.tokens import create_token

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE_SETTINGS = {"httponly": True, "secure": COOKIE_SECURE, "samesite": "lax", "path": "/"}
BROWSER_COOKIE = "__Host-portview_browser" if COOKIE_SECURE else "portview_browser"

_recovery_limiter = LoginLimiter()
_email_limiter = LoginLimiter(max_failures=3, window=timedelta(hours=1))


@router.post("/login", response_model=UserRead | VerificationChallenge)
def login(
    credentials: LoginRequest,
    request: Request,
    response: Response,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    record_failure: Callable[[], None] = Depends(checked_attempt),
):
    """Check the password and request a second factor for enrolled accounts."""
    found = users_service.find_by_email(db, credentials.email, for_update=True)
    user = users_service.check_credentials(found, credentials.password)
    if user is None:
        record_failure()
        if found is not None:
            activity.record(
                db,
                found,
                ActivityKind.SIGN_IN_FAILED,
                _client_label(request),
                method=AuthMethod.PASSWORD,
            )
            db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password.")

    challenge = passkeys.begin_login(db, user)
    if challenge is not None:
        return challenge
    return _sign_in(db, user, request, response, tasks, AuthMethod.PASSWORD)


@router.post("/login/verify", response_model=VerifiedLogin, dependencies=[Depends(checked_attempt)])
def verify_login(
    proof: VerifyFactor,
    request: Request,
    response: Response,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Start a session after a verified passkey or a single-use recovery code."""
    user, replacement = passkeys.verify_login(db, proof, _client_label(request))
    signed_in = _sign_in(db, user, request, response, tasks, proof.method)
    return VerifiedLogin(user=signed_in, replacement_code=replacement)


def _client_label(request: Request) -> str:
    return user_sessions_service.describe_client(request.headers.get("user-agent", ""))


def _sign_in(
    db: Session,
    user: User,
    request: Request,
    response: Response,
    tasks: BackgroundTasks,
    method: AuthMethod,
) -> UserRead:
    now = datetime.now(UTC)
    session = user_sessions_service.start_session(
        db, user, now, user_agent=request.headers.get("user-agent", "")
    )
    browser = activity.record_sign_in(
        db, user, now, session.client_label, method, request.cookies.get(BROWSER_COOKIE)
    )
    db.commit()
    response.set_cookie(
        SESSION_COOKIE,
        create_token(session.id, now),
        max_age=SESSION_MINUTES * 60,
        **COOKIE_SETTINGS,
    )
    if browser is not None:
        response.set_cookie(
            BROWSER_COOKIE,
            browser.marker,
            max_age=int(activity.RETENTION.total_seconds()),
            **COOKIE_SETTINGS,
        )
        notify_sign_in(
            tasks,
            user.email,
            session.client_label,
            now,
            unfamiliar=browser.unfamiliar,
            recovered=method == AuthMethod.RECOVERY_CODE,
        )
    return UserRead.from_user(user, AI_ENABLED)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    response: Response,
    session: UserSession | None = Depends(find_current_session),
    db: Session = Depends(get_db),
):
    """Sign out by ending the session and clearing its cookie."""
    if session is not None:
        activity.record(db, session.user, ActivityKind.SIGNED_OUT, session.client_label)
        user_sessions_service.end_session(db, session, datetime.now(UTC))
    response.delete_cookie(SESSION_COOKIE, **COOKIE_SETTINGS)


@router.get("/sessions", response_model=SessionOverview)
def read_sessions(
    response: Response,
    session: UserSession = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    """Show this sign-in and the account's other active sessions, newest first."""
    response.headers["Cache-Control"] = "no-store"
    can_manage = not users_service.password_is_locked(session.user)
    others = (
        user_sessions_service.other_sessions(db, session, datetime.now(UTC)) if can_manage else []
    )
    return {"current": session, "others": others, "can_manage": can_manage}


def _revoke_sessions(db: Session, session: UserSession, reference: UUID | None) -> None:
    if users_service.password_is_locked(session.user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account cannot manage other sessions.")
    count = user_sessions_service.revoke_other_sessions(db, session, reference)
    if count is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue.")
    if reference is not None and count == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This session is no longer available.")
    if count:
        activity.record(
            db,
            session.user,
            ActivityKind.SESSIONS_REVOKED,
            session.client_label,
            sessions_ended=count,
        )
    db.commit()


@router.delete("/sessions/others", status_code=status.HTTP_204_NO_CONTENT)
def revoke_all_other_sessions(
    session: UserSession = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    """Sign out everywhere except this session."""
    _revoke_sessions(db, session, None)


@router.delete("/sessions/others/{reference}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_other_session(
    reference: UUID,
    session: UserSession = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    """End another active session belonging to this account."""
    _revoke_sessions(db, session, reference)


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    change: PasswordChange,
    session: UserSession = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    """Set a new password, and sign the user out everywhere else."""
    user = user_sessions_service.lock_current_account(db, session)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue.")
    if users_service.password_is_locked(user):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "The password of this account cannot be changed."
        )
    if users_service.check_credentials(user, change.current_password) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The current password is incorrect.")
    problem = password_problem(change.new_password)
    if problem is not None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, problem)

    ended = users_service.set_password(db, user, change.new_password, keep_session_id=session.id)
    activity.record(
        db, user, ActivityKind.PASSWORD_CHANGED, session.client_label, sessions_ended=ended
    )
    db.commit()


def _limit_links(request: Request, action: str) -> None:
    # Requests for one type of link must not exhaust the others.
    key = f"{request.url.path}:{client_address(request)}"
    wait = _recovery_limiter.acquire(key, datetime.now(UTC))
    if wait is not None:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many {action} attempts. Please try again later.",
            headers={"Retry-After": str(ceil(wait.total_seconds()))},
        )


@router.post("/register", status_code=status.HTTP_202_ACCEPTED)
def request_registration(
    body: RegistrationRequest, request: Request, tasks: BackgroundTasks
) -> dict[str, str]:
    """Send a verification link without disclosing whether an account exists."""
    _limit_links(request, "registration")
    settings = mail_settings()
    if settings is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Account creation is unavailable. Please try again later or explore the demo.",
        )
    if _email_limiter.acquire(f"signup:{body.email}", datetime.now(UTC)) is None:
        tasks.add_task(registration.send_link, settings, body.email)
    return {"detail": "If this email can be registered, a verification link will be sent."}


@router.post("/register/complete", status_code=status.HTTP_201_CREATED)
def complete_registration(
    body: CompleteRegistration, request: Request, db: Session = Depends(get_db)
) -> dict[str, str]:
    """Create a personal account only after the email owner chooses their password."""
    _limit_links(request, "registration")
    problem = password_problem(body.password)
    if problem is not None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, problem)
    if not registration.complete(db, body.token, body.name, body.password):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This verification link is invalid or has expired. Request a new link.",
        )
    return {"detail": "Your account is ready. Sign in to continue."}


@router.post(
    "/forgot-password", status_code=status.HTTP_202_ACCEPTED, response_model=PasswordResetAccepted
)
def forgot_password(body: ForgotPassword, request: Request, tasks: BackgroundTasks):
    """Accept a reset request without disclosing whether the account exists."""
    _limit_links(request, "recovery")
    settings = mail_settings()
    if settings is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Password recovery is unavailable. Please contact the site administrator.",
        )
    email = body.email.strip().lower()
    if _email_limiter.acquire(email, datetime.now(UTC)) is None:
        tasks.add_task(password_recovery.send_link, settings, email)
    return {"detail": "If the account is eligible, a password reset link will be sent."}


@router.post("/reset-password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(
    body: ResetPassword,
    request: Request,
    response: Response,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Use a recovery link once and require a fresh sign-in on every device."""
    _limit_links(request, "recovery")
    problem = password_problem(body.new_password)
    if problem is not None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, problem)
    email = password_recovery.reset_password(
        db, body.token, body.new_password, client_label=_client_label(request)
    )
    if email is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This password reset link is invalid or has expired. Request a new link.",
        )
    response.delete_cookie(SESSION_COOKIE, **COOKIE_SETTINGS)
    settings = mail_settings()
    if settings is not None:
        tasks.add_task(notify_password_changed, settings, email)


@router.get("/me", response_model=UserRead)
def read_current_user(user: User = Depends(get_current_user)):
    """Return the signed-in user."""
    return UserRead.from_user(user, AI_ENABLED)
