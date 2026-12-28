import logging
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import config
from app.models import DeliveryStatus, ReportDelivery, ReportSubscription, User
from app.observability import log_event
from app.portfolio_scope import portfolio_for
from app.schemas.report import DeliveryHistory, DeliverySchedule, ReportPreference, ReportSettings
from app.services import mail, users
from app.services.ledger_errors import InvalidEntry
from app.services.portfolio_report import build_report, period_start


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
    return period_start(frequency, end), end


def _available(user: User) -> bool:
    return not users.password_is_locked(user) and config.portfolio_report_mail() is not None


def delivery_history(db: Session, user_id: int, limit: int, offset: int) -> DeliveryHistory:
    owned = ReportDelivery.user_id == user_id
    total = db.scalar(select(func.count()).select_from(ReportDelivery).where(owned))
    items = db.scalars(
        select(ReportDelivery)
        .where(owned)
        .order_by(ReportDelivery.date_to.desc(), ReportDelivery.frequency.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return DeliveryHistory(
        items=items, total=total, limit=limit, offset=offset, timezone=config.MARKET_TIMEZONE
    )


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
        if subscription.attempts:
            _record(db, subscription, DeliveryStatus.CANCELLED, datetime.now(UTC))
        db.delete(subscription)
    db.commit()
    return report_settings(db, user)


def _record(db: Session, row: ReportSubscription, status: DeliveryStatus, now: datetime) -> None:
    start, end = report_period(row.frequency, row.scheduled_for)
    delivery = db.get(ReportDelivery, (row.user_id, end, row.frequency))
    if delivery is None:
        delivery = ReportDelivery(
            user_id=row.user_id, date_from=start, date_to=end, frequency=row.frequency
        )
        db.add(delivery)
    if delivery.status == DeliveryStatus.RETRYING and status != DeliveryStatus.RETRYING:
        delivery.is_read = False
    delivery.status = status
    delivery.attempts = row.attempts
    delivery.updated_at = now
    delivery.next_retry_at = row.next_attempt_at if status == DeliveryStatus.RETRYING else None


def _deliver(
    db: Session, settings: config.MailSettings, row: ReportSubscription, user: User, now: datetime
) -> DeliveryStatus:
    if not user.is_active or users.password_is_locked(user):
        return DeliveryStatus.CANCELLED
    if now - row.scheduled_for >= mail.MAX_AGE:
        return DeliveryStatus.EXPIRED
    start, end = report_period(row.frequency, row.scheduled_for)
    try:
        with portfolio_for(db, user):
            report = build_report(db, start, end, row.frequency, settings.origin)
    except (InvalidEntry, ArithmeticError, ValueError) as error:
        log_event(
            "report_generation_failed", level=logging.WARNING, error=error, job="portfolio_report"
        )
        return DeliveryStatus.INVALID
    if report is None:
        return DeliveryStatus.EMPTY
    row.attempts += 1
    if mail.send(
        settings,
        user.email,
        report.subject,
        report.text,
        html=report.html,
        idempotency_key=f"portview/report/{user.id}/{row.frequency}/{end}",
        job="portfolio_report",
    ):
        row.last_sent_at = now
        return DeliveryStatus.SENT
    if row.attempts <= len(mail.RETRY_DELAYS):
        row.next_attempt_at = now + mail.RETRY_DELAYS[row.attempts - 1]
        return DeliveryStatus.RETRYING
    return DeliveryStatus.FAILED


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
    status = _deliver(db, settings, row, user, now)
    attempts = row.attempts
    _record(db, row, status, now)
    if status == DeliveryStatus.CANCELLED:
        db.delete(row)
    elif status != DeliveryStatus.RETRYING:
        row.attempts = 0
        row.scheduled_for = row.next_attempt_at = next_delivery(row.frequency, now)
    db.commit()
    mail.log_delivery("portfolio_report", status, attempts)
    return 1
