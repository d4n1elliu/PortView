from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import UserSession
from app.modules.passkeys import service
from app.modules.passkeys.schemas import (
    BeginChange,
    PasskeyChange,
    PasskeyOverview,
    RegisterPasskey,
    RegistrationChallenge,
    VerificationChallenge,
    VerifyFactor,
)
from app.routes.auth_checks import checked_attempt, notify_security_change
from app.routes.dependencies import get_current_session
from app.services import users
from app.services.user_sessions import lock_current_account

router = APIRouter(prefix="/auth/passkeys", tags=["auth"])

NOTICES = {
    "remove": "A passkey was removed from your PortView account.",
    "regenerate": "Your PortView recovery codes were replaced.",
    "disable": "Two-factor authentication was turned off for your PortView account.",
}


def _manager(
    session: UserSession = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> UserSession:
    user = lock_current_account(db, session)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue.")
    if not users.is_personal_account(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account cannot manage passkeys.")
    return session


@router.get("", response_model=PasskeyOverview)
def read_passkeys(
    response: Response,
    session: UserSession = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return service.overview(db, session.user)


@router.post(
    "/options",
    response_model=VerificationChallenge | RegistrationChallenge,
    dependencies=[Depends(checked_attempt)],
)
def begin_change(
    change: BeginChange, session: UserSession = Depends(_manager), db: Session = Depends(get_db)
):
    """Check the password and bind a passkey change to this sign-in."""
    return service.begin_change(db, session, change)


@router.post(
    "/verify",
    response_model=RegistrationChallenge | PasskeyChange,
    dependencies=[Depends(checked_attempt)],
)
def verify_change(
    proof: VerifyFactor,
    tasks: BackgroundTasks,
    session: UserSession = Depends(_manager),
    db: Session = Depends(get_db),
):
    """Verify the existing factor before making the requested change."""
    action, result = service.verify_change(db, session, proof)
    if action in NOTICES:
        notify_security_change(tasks, session.user.email, NOTICES[action])
    return result


@router.post("/register", response_model=PasskeyChange, dependencies=[Depends(checked_attempt)])
def register_passkey(
    data: RegisterPasskey,
    tasks: BackgroundTasks,
    session: UserSession = Depends(_manager),
    db: Session = Depends(get_db),
):
    """Verify the new passkey and return recovery codes on first enrolment."""
    result = service.register(db, session, data)
    notify_security_change(
        tasks, session.user.email, "A passkey was added to your PortView account."
    )
    return result
