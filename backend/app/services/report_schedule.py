import logging
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import config
from app.models import ReportSubscription, User
from app.schemas.report import DeliverySchedule, ReportPreference, ReportSettings
from app.services import mail, users
from app.services.ledger_errors import InvalidEntry
from app.services.portfolio_report import build_report

logger = logging.getLogger(__name__)


def next_delivery(frequency: str, now: datetime) -> datetime:
    zone = ZoneInfo(config.MARKET_TIMEZONE)
    today = now.astimezone(zone).date()
    if frequency == "weekly":
        due = today + timedelta(days=7 - today.weekday())
    else:
        due = (today.replace(day=28) + timedelta(days=4)).replace(day=1)
    return datetime.combine(due, time(8), zone).astimezone(UTC)


def report_period(frequency: str, scheduled_for: datetime) -> tuple[date, date]:
    end = scheduled_for.astimezone(ZoneInfo(config.MARKET_TIMEZONE)).date() - timedelta(days=1)
    start = end - timedelta(days=6) if frequency == "weekly" else end.replace(day=1)
    return start, end


def _available(user: User) -> bool:
    return not users.password_is_locked(user) and config.portfolio_report_mail() is not None


def report_settings(db: Session, user: User) -> ReportSettings:
    subscriptions = db.scalars(
        select(ReportSubscription).where(ReportSubscription.user_id == user.id)
    )
    schedules = {
        row.frequency: DeliverySchedule(
            next_attempt_at=row.next_attempt_at, last_sent_at=row.last_sent_at
        )
        for row in subscriptions
    }
    return ReportSettings(available=_available(user), timezone=config.MARKET_TIMEZONE, **schedules)


def set_preference(
    db: Session, user_id: int, preference: ReportPreference
) -> ReportSettings | None:
    user = db.get(User, user_id, with_for_update=True, populate_existing=True)
    if not user or not user.is_active or (preference.enabled and not _available(user)):
        return None
    frequency = preference.frequency
    subscription = db.get(ReportSubscription, (user_id, frequency))
    if preference.enabled and not subscription:
        due = next_delivery(frequency, datetime.now(UTC))
        db.add(
            ReportSubscription(
                user_id=user_id, frequency=frequency, scheduled_for=due, next_attempt_at=due
            )
        )
    elif subscription and not preference.enabled:
        db.delete(subscription)
    db.commit()
    return report_settings(db, user)


def _deliver(
    db: Session, settings: config.MailSettings, row: ReportSubscription, user: User, now: datetime
) -> None:
    if not user.is_active or users.password_is_locked(user):
        db.delete(row)
        return
    if now - row.scheduled_for < mail.MAX_AGE:
        start, end = report_period(row.frequency, row.scheduled_for)
        try:
            report = build_report(db, start, end, row.frequency, settings.origin)
        except (InvalidEntry, ArithmeticError, ValueError) as error:
            logger.error("Portfolio report skipped (%s)", type(error).__name__)
            report = None
        if report:
            accepted = mail.send(
                settings,
                user.email,
                report.subject,
                report.text,
                html=report.html,
                idempotency_key=f"portview/report/{user.id}/{row.frequency}/{end}",
            )
            if accepted:
                row.last_sent_at = now
            elif row.attempts < len(mail.RETRY_DELAYS):
                row.next_attempt_at = now + mail.RETRY_DELAYS[row.attempts]
                row.attempts += 1
                return
            else:
                logger.error("Portfolio report email retry limit reached")
    row.attempts = 0
    row.scheduled_for = row.next_attempt_at = next_delivery(row.frequency, now)


def deliver_next(db: Session, settings: config.MailSettings, now: datetime) -> float:
    due = db.execute(
        select(ReportSubscription, User)
        .join(User, User.id == ReportSubscription.user_id)
        .where(ReportSubscription.next_attempt_at <= now)
        .order_by(
            ReportSubscription.next_attempt_at,
            ReportSubscription.user_id,
            ReportSubscription.frequency,
        )
        .limit(1)
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    ).one_or_none()
    if due is None:
        upcoming = db.scalar(
            select(ReportSubscription.next_attempt_at)
            .order_by(ReportSubscription.next_attempt_at)
            .limit(1)
        )
        hourly = 3600 - now.minute * 60 - now.second
        return min(hourly, max(5, (upcoming - now).total_seconds())) if upcoming else hourly
    row, user = due
    _deliver(db, settings, row, user, now)
    db.commit()
    return 1
