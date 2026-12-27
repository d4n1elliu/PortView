from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from math import ceil

from fastapi import BackgroundTasks, Depends, HTTPException, Request, Response, status

from app.config import mail_settings
from app.modules.passkeys import service
from app.services import mail
from app.services.login_limiter import LoginLimiter

_login_limiter = LoginLimiter()


def get_login_limiter() -> LoginLimiter:
    return _login_limiter


def client_address(request: Request) -> str:
    # Caddy appends the client address to the forwarded chain.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


def _too_many_failures(wait: timedelta) -> HTTPException:
    seconds = ceil(wait.total_seconds())
    minutes = ceil(seconds / 60)
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        f"Too many failed sign-ins. Try again in {minutes} "
        f"{'minute' if minutes == 1 else 'minutes'}.",
        headers={"Retry-After": str(seconds)},
    )


def checked_attempt(
    request: Request, response: Response, limiter: LoginLimiter = Depends(get_login_limiter)
) -> Iterator[Callable[[], None]]:
    response.headers["Cache-Control"] = "no-store"
    address = client_address(request)
    wait = limiter.retry_after(address, datetime.now(UTC))
    if wait is not None:
        raise _too_many_failures(wait)

    def record_failure() -> None:
        limiter.record_failure(address, datetime.now(UTC))

    try:
        yield record_failure
    except service.InvalidFactor as error:
        record_failure()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(error)) from None
    except service.ChallengeExpired:
        record_failure()
        raise HTTPException(
            status.HTTP_410_GONE, "This verification has expired. Start again with your password."
        ) from None
    except service.ChangeConflict as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from None
    except service.SiteUnavailable:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Passkeys are unavailable. Please contact the site administrator.",
        ) from None


def notify_security_change(
    tasks: BackgroundTasks,
    email: str,
    message: str,
    *,
    advice: str = "If this wasn't you, contact the site administrator immediately.",
) -> None:
    settings = mail_settings()
    if settings:
        tasks.add_task(
            mail.send,
            settings,
            email,
            "PortView account security notice",
            f"{message}\n\n{advice}",
            job="account_security",
        )


def notify_sign_in(
    tasks: BackgroundTasks,
    email: str,
    client_label: str,
    now: datetime,
    *,
    unfamiliar: bool,
    recovered: bool,
) -> None:
    if not (unfamiliar or recovered):
        return
    message = (
        "A recovery code was used to sign in to PortView"
        if recovered
        else "Someone signed in to PortView"
    )
    if unfamiliar:
        message += " from an unfamiliar browser"
    notify_security_change(
        tasks,
        email,
        f"{message}.\n\n{client_label} · {now:%d %b %Y, %H:%M UTC}",
        advice="If you don’t recognise this sign-in, open Account in PortView, sign out other "
        "sessions and change your password. If you can’t sign in, contact the site administrator.",
    )
