from dataclasses import dataclass, replace
from datetime import datetime

from sqlalchemy import DateTime, String, cast, delete, func, literal, or_, select, union_all, update
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.config import MARKET_TIMEZONE
from app.models import (
    ActivityKind,
    AuthMethod,
    DeliveryStatus,
    NotificationMute,
    PortfolioAlert,
    PriceAlert,
    ReportDelivery,
    Security,
    SecurityEvent,
)
from app.modules.notifications.schemas import BellCategory, Category


def _active_mutes(user_id: int, now: datetime):
    return select(NotificationMute.category, NotificationMute.muted_until).where(
        NotificationMute.user_id == user_id,
        or_(NotificationMute.muted_until.is_(None), NotificationMute.muted_until > now),
    )


def active_mutes(db: Session, user_id: int, now: datetime):
    return (
        db.execute(_active_mutes(user_id, now).order_by(NotificationMute.category)).mappings().all()
    )


def mute(db: Session, user_id: int, category: BellCategory, until: datetime | None) -> None:
    change = insert(NotificationMute).values(user_id=user_id, category=category, muted_until=until)
    db.execute(
        change.on_conflict_do_update(
            index_elements=[NotificationMute.user_id, NotificationMute.category],
            set_={"muted_until": change.excluded.muted_until},
        )
    )


def resume(db: Session, user_id: int, category: BellCategory) -> None:
    db.execute(
        delete(NotificationMute).where(
            NotificationMute.user_id == user_id, NotificationMute.category == category
        )
    )


@dataclass(frozen=True)
class Source:
    category: Category
    model: type[PortfolioAlert | PriceAlert | ReportDelivery | SecurityEvent]
    key: ColumnElement
    timestamp: ColumnElement
    visible: ColumnElement
    fields: dict

    @property
    def identifier(self):
        return literal(self.category + ":") + cast(self.key, String)

    def starting_at(self, since: datetime):
        recent = self.timestamp >= since
        if self.category == "watchlist":
            # Legacy crossings have only a market date. Keep the caller's calendar day.
            recent = or_(recent, self.timestamp.is_(None) & (PriceAlert.price_date >= since.date()))
        return replace(self, visible=self.visible & recent)

    def items(self, unread_only: bool):
        # Project only public fields. In particular, never load browser recognition data.
        pairs = [part for pair in self.fields.items() for part in pair]
        event = func.jsonb_build_object("category", self.category, *pairs, type_=JSONB)
        order_time = self.timestamp
        if self.category == "watchlist":
            legacy_close = func.timezone(MARKET_TIMEZONE, cast(PriceAlert.price_date, DateTime))
            order_time = func.coalesce(self.timestamp, legacy_close)
        query = (
            select(
                self.identifier.label("id"),
                self.timestamp.label("occurred_at"),
                self.model.is_read.label("is_read"),
                event.label("event"),
                order_time.label("order_time"),
            )
            .select_from(self.model)
            .where(self.visible)
        )
        if self.category == "watchlist":
            query = query.join(Security, Security.id == PriceAlert.security_id)
        if unread_only:
            query = query.where(self.model.is_read.is_(False))
        return query


def sources(
    user_id: int,
    personal: bool,
    security_cutoff: datetime,
    category: Category | None,
    since: datetime | None = None,
) -> list[Source]:
    result = []
    if category in (None, "watchlist"):
        result.append(
            Source(
                "watchlist",
                PriceAlert,
                PriceAlert.id,
                PriceAlert.created_at,
                PriceAlert.user_id == user_id,
                {
                    "ticker": Security.ticker,
                    "currency": PriceAlert.currency,
                    "price_date": PriceAlert.price_date,
                    "close": cast(PriceAlert.close, String),
                    "target_price": cast(PriceAlert.target_price, String),
                    "direction": PriceAlert.direction,
                },
            )
        )
    if category in (None, "reports"):
        result.append(
            Source(
                "reports",
                ReportDelivery,
                ReportDelivery.frequency + ":" + func.to_char(ReportDelivery.date_to, "YYYY-MM-DD"),
                ReportDelivery.updated_at,
                (ReportDelivery.user_id == user_id)
                & (ReportDelivery.status != DeliveryStatus.RETRYING),
                {
                    "frequency": ReportDelivery.frequency,
                    "date_from": ReportDelivery.date_from,
                    "date_to": ReportDelivery.date_to,
                    "status": ReportDelivery.status,
                },
            )
        )
    if personal and category in (None, "health"):
        result.append(
            Source(
                "health",
                PortfolioAlert,
                PortfolioAlert.id,
                PortfolioAlert.created_at,
                PortfolioAlert.user_id == user_id,
                {
                    "details": PortfolioAlert.details,
                    "resolved_on": PortfolioAlert.resolved_on,
                    "awaiting_data": PortfolioAlert.awaiting_data,
                },
            )
        )
    if personal and category in (None, "security"):
        noteworthy = or_(
            SecurityEvent.kind.not_in([ActivityKind.SIGNED_IN, ActivityKind.SIGNED_OUT]),
            SecurityEvent.new_browser.is_(True),
            SecurityEvent.method == AuthMethod.RECOVERY_CODE,
        )
        result.append(
            Source(
                "security",
                SecurityEvent,
                SecurityEvent.id,
                SecurityEvent.created_at,
                (SecurityEvent.user_id == user_id)
                & (SecurityEvent.created_at > security_cutoff)
                & noteworthy,
                {
                    "kind": SecurityEvent.kind,
                    "method": SecurityEvent.method,
                    "client_label": SecurityEvent.client_label,
                    "sessions_ended": SecurityEvent.sessions_ended,
                    "new_browser": SecurityEvent.new_browser,
                },
            )
        )
    return [source.starting_at(since) for source in result] if since is not None else result


def counts(db: Session, feeds: list[Source]) -> tuple[int, int]:
    if not feeds:
        return 0, 0
    query = union_all(
        *(
            select(func.count(), func.count().filter(source.model.is_read.is_(False)))
            .select_from(source.model)
            .where(source.visible)
            for source in feeds
        )
    )
    rows = db.execute(query).all()
    return sum(row[0] for row in rows), sum(row[1] for row in rows)


def bell_counts(db: Session, feeds: list[Source], user_id: int, now: datetime):
    # Poll the badge in one query, including muted categories that have no unread items.
    counts = union_all(
        *(
            select(literal(source.category).label("category"), func.count().label("unread"))
            .select_from(source.model)
            .where(source.visible, source.model.is_read.is_(False))
            for source in feeds
        )
    ).subquery()
    muted = _active_mutes(user_id, now).subquery()
    return db.execute(
        select(counts.c.category, counts.c.unread, muted.c.category.is_not(None).label("muted"))
        .outerjoin(muted, counts.c.category == muted.c.category)
        .order_by(counts.c.category)
    ).all()


def page(db: Session, feeds: list[Source], unread_only: bool, limit: int, offset: int):
    items = union_all(*(source.items(unread_only) for source in feeds)).subquery()
    query = (
        select(items.c.id, items.c.occurred_at, items.c.is_read, items.c.event)
        .order_by(items.c.order_time.desc(), items.c.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return db.execute(query).mappings().all()


def set_read(db: Session, source: Source, identifier: str, is_read: bool) -> bool:
    query = (
        update(source.model)
        .where(source.visible, source.identifier == identifier)
        .values(is_read=is_read)
    )
    return db.execute(query.execution_options(synchronize_session=False)).rowcount == 1


def mark_all_read(db: Session, feeds: list[Source], through: datetime) -> None:
    for source in feeds:
        db.execute(
            update(source.model)
            .where(
                source.visible,
                source.model.is_read.is_(False),
                or_(source.timestamp.is_(None), source.timestamp <= through),
            )
            .values(is_read=True)
            .execution_options(synchronize_session=False)
        )
