from collections import defaultdict
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy.orm import Session

from app import config
from app.models import HealthAlertPreference, PortfolioAlert, User
from app.modules.health_alerts import repository
from app.modules.health_alerts.schemas import (
    AlertKind,
    AlertStatus,
    DrawdownAlert,
    HealthAlertPage,
    HealthOverview,
    HealthPreferenceChange,
    HealthPreferences,
)
from app.portfolio_scope import owner_for, portfolio_for
from app.services import users
from app.services.portfolio_health import HealthAssessment, portfolio_health

DEFAULT_LIMIT = Decimal("10.00")


def _settings(user: User, saved: HealthAlertPreference | None) -> HealthPreferences:
    allowed = users.is_personal_account(user)
    return HealthPreferences(
        can_manage=allowed,
        email_available=allowed and config.health_alert_mail() is not None,
        drawdown_limit_pct=saved.drawdown_limit_pct if saved else DEFAULT_LIMIT,
        email_kinds=saved.email_kinds if saved else [],
    )


def preferences(db: Session, user: User) -> HealthPreferences:
    saved = db.get(HealthAlertPreference, user.id) if users.is_personal_account(user) else None
    return _settings(user, saved)


def overview(db: Session, user: User) -> HealthOverview:
    report = portfolio_health(db).report
    return HealthOverview(**report.model_dump(), preferences=preferences(db, user))


def change_preferences(
    db: Session, user: User, change: HealthPreferenceChange
) -> HealthPreferences | None:
    if not users.is_personal_account(user):
        return None
    (saved,) = repository.lock_preferences(db, [user.id])
    if change.email_kinds is not None:
        added = set(change.email_kinds) - set(saved.email_kinds)
        if added and config.health_alert_mail() is None:
            return None
        saved.email_kinds = change.email_kinds
    if change.drawdown_limit_pct is not None:
        saved.drawdown_limit_pct = change.drawdown_limit_pct
    for alert in repository.open_alerts(db, [user.id]):
        kind = alert.details["kind"]
        if kind not in saved.email_kinds or (
            kind == "drawdown" and Decimal(alert.details["decline_pct"]) < saved.drawdown_limit_pct
        ):
            cancel_pending(alert)
    db.commit()
    return _settings(user, saved)


def alert_history(
    db: Session,
    user: User,
    status: AlertStatus | None,
    limit: int,
    offset: int,
    kind: AlertKind | None,
) -> HealthAlertPage:
    allowed = users.is_personal_account(user)
    saved = db.get(HealthAlertPreference, user.id) if allowed else None
    rows, total, active = (
        repository.history(db, user.id, status, limit, offset, kind) if saved else ([], 0, 0)
    )
    return HealthAlertPage(
        available=allowed,
        checked_on=saved.checked_on if saved else None,
        items=rows,
        total=total,
        active=active,
        limit=limit,
        offset=offset,
    )


def cancel_pending(alert: PortfolioAlert) -> None:
    if alert.email_status == "pending":
        alert.email_status = "cancelled"
        alert.next_attempt_at = None


def current_issues(assessment: HealthAssessment, limit: Decimal) -> dict[str, dict]:
    issues = {}
    for alert in assessment.report.alerts:
        ticker = getattr(alert, "ticker", None) or ""
        key = f"{alert.kind}:{alert.currency}:{ticker}"
        issues[key] = alert.model_dump(mode="json")
    drawdown = assessment.report.drawdown
    if drawdown and drawdown.decline_pct >= limit:
        breach = DrawdownAlert(**drawdown.model_dump(), limit_pct=limit)
        issues["drawdown"] = breach.model_dump(mode="json")
    return issues


def _unavailable(assessment: HealthAssessment, details: dict) -> bool:
    if details["kind"] == "drawdown":
        return assessment.awaiting_drawdown
    return (
        details["kind"] in ("concentration", "drift")
        and details["currency"] in assessment.unavailable_allocations
    )


def _reconcile(
    db: Session,
    assessment: HealthAssessment,
    settings: HealthAlertPreference,
    previous: list[PortfolioAlert],
    now: datetime,
) -> None:
    today = assessment.report.as_of
    if settings.checked_on and today < settings.checked_on:
        return
    settings.checked_on = today
    issues = current_issues(assessment, settings.drawdown_limit_pct)
    for row in previous:
        details = issues.pop(row.alert_key, None)
        if details is not None:
            row.details = details
            row.last_seen_on = today
            row.awaiting_data = False
            continue

        # An unavailable check cannot prove a breach has cleared.
        row.awaiting_data = _unavailable(assessment, row.details)
        if not row.awaiting_data:
            row.resolved_on = today
        cancel_pending(row)

    batch = uuid4()
    for key, details in issues.items():
        notify = details["kind"] in settings.email_kinds
        db.add(
            PortfolioAlert(
                user_id=settings.user_id,
                alert_key=key,
                details=details,
                opened_on=today,
                last_seen_on=today,
                created_at=now,
                batch_id=batch if notify else None,
                email_status="pending" if notify else "off",
                next_attempt_at=now if notify else None,
            )
        )


def record_health_alerts(db: Session, today: date) -> None:
    eligible = {
        user.id: user for user in repository.active_users(db) if users.is_personal_account(user)
    }
    if not eligible:
        return
    ids = list(eligible)
    settings = repository.lock_preferences(db, ids)
    previous = defaultdict(list)
    for row in repository.open_alerts(db, ids):
        previous[row.user_id].append(row)
    groups = defaultdict(list)
    for account in settings:
        groups[owner_for(eligible[account.user_id])].append(account)
    now = datetime.now(UTC)
    for group in groups.values():
        with portfolio_for(db, eligible[group[0].user_id]):
            assessment = portfolio_health(db, as_of=today)
            for account in group:
                _reconcile(db, assessment, account, previous[account.user_id], now)
