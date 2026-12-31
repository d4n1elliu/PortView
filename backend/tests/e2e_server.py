"""Test-only entry point mounted into the disposable API container."""

import json
import os
from contextlib import nullcontext
from datetime import UTC, date, datetime, timedelta
from email.message import EmailMessage
from pathlib import Path
from unittest.mock import patch

import uvicorn
from sqlalchemy import select, text

from app.database import SessionLocal, engine
from app.main import app
from app.models import (
    CashTransfer,
    DeliveryStatus,
    IncomePayment,
    Price,
    PriceAlert,
    ReportDelivery,
    Security,
    Trade,
    User,
)
from app.modules.health_alerts.service import record_health_alerts
from app.services import mail
from app.services.market_time import market_today
from scripts.seed import SECURITIES, seed_securities
from scripts.seed_users import build_demo_users, seed_users

INBOX = Path("/tmp/portview-inbox.jsonl")


@app.get("/e2e/failure", include_in_schema=False)
def fail_request():
    raise RuntimeError("Private test details")


def latest_weekdays(today: date) -> tuple[date, date]:
    latest = today - timedelta(days=max(0, today.weekday() - 4))
    previous = latest - timedelta(days=3 if latest.weekday() == 0 else 1)
    return previous, latest


def seed() -> None:
    if (engine.url.host, engine.url.database) != ("db", "portview_e2e_test"):
        raise RuntimeError("Expected the disposable browser test database")
    with SessionLocal() as db:
        if not db.scalar(text("SELECT row_security_active('cash_transfers')")):
            raise RuntimeError("Browser tests require active portfolio row security")
        seed_securities(db, SECURITIES)
        seed_users(db, build_demo_users(os.environ))
        bhp = db.scalar(select(Security).where(Security.ticker == "BHP"))
        portfolio = os.environ.get("E2E_PORTFOLIO")
        if portfolio == "catalogue":
            _, latest = latest_weekdays(market_today())
            db.add(Price(security=bhp, price_date=latest, close=45))
            db.add(Trade(security=bhp, trade_date=latest, side="BUY", quantity=10, price=40))
            for number in range(1, 28):
                security = Security(
                    ticker=f"SEC{number:02d}",
                    name=f"Sample company {number}",
                    sector="Industrials",
                    asset_class="Equity",
                )
                day = latest - timedelta(days=7) if number == 27 else latest
                db.add(Price(security=security, price_date=day, close=number))
            db.commit()
            return
        if portfolio == "history":
            january = date(2025, 1, 31)
            february = date(2025, 2, 3)
            for day, close in (
                (january, 40),
                (february, 45),
                (date(2025, 4, 30), 41),
                (date(2025, 6, 30), 43),
                (date(2025, 7, 31), 46),
                (date(2025, 8, 29), 44),
            ):
                db.add(Price(security=bhp, price_date=day, close=close))
            # Sorting by quantity used to drop the largest buy from the chart.
            db.add(
                Trade(security=bhp, trade_date=date(2025, 1, 3), side="BUY", quantity=10, price=40)
            )
            db.add(Trade(security=bhp, trade_date=january, side="BUY", quantity=1000, price=40))
            for quantity in range(11, 510):
                db.add(
                    Trade(
                        security=bhp, trade_date=february, side="BUY", quantity=quantity, price=45
                    )
                )
            cba = db.scalar(select(Security).where(Security.ticker == "CBA"))
            db.add(Trade(security=cba, trade_date=january, side="BUY", quantity=10, price=100))
            db.add(Trade(security=cba, trade_date=february, side="SELL", quantity=10, price=110))
            db.add(Price(security=cba, price_date=january, close=100))
            db.add(Price(security=cba, price_date=february, close=110))
            tls = db.scalar(select(Security).where(Security.ticker == "TLS"))
            rio = db.scalar(select(Security).where(Security.ticker == "RIO"))
            previous, latest = latest_weekdays(market_today())
            db.add(Price(security=tls, price_date=previous, close=3.125))
            db.add(Price(security=tls, price_date=latest, close=3.125))
            db.add(Price(security=rio, price_date=latest, close=120))
            db.commit()
            return
        if portfolio in ("empty", "review"):
            today = market_today()
            db.add(Price(security=bhp, price_date=today, close=45))
            if portfolio == "empty":
                cba = db.scalar(select(Security).where(Security.ticker == "CBA"))
                previous, latest = latest_weekdays(today)
                db.add(Price(security=cba, price_date=previous, close=125))
                db.add(Price(security=cba, price_date=latest, close=100))
            if portfolio == "review":
                # A legacy oversale after a full page of trades, with no opening deposit.
                for day, count in ((date(2025, 1, 3), 1), (date(2025, 1, 6), 25)):
                    for _ in range(count):
                        db.add(
                            Trade(security=bhp, trade_date=day, side="BUY", quantity=1, price=40)
                        )
                db.add(
                    Trade(
                        security=bhp,
                        trade_date=date(2025, 1, 6),
                        side="SELL",
                        quantity=30,
                        price=40,
                    )
                )
            db.commit()
            return
        owner = db.scalar(select(User).where(User.email == "operations@example.com"))
        for email, name in (
            ("passkeys@example.org", "Passkey tester"),
            ("activity@example.org", "Security activity tester"),
            ("health@example.org", "Health alerts tester"),
            ("inbox@example.org", "Notification tester"),
            ("preferences@example.org", "Notification preferences tester"),
            ("views@example.org", "Saved views tester"),
            ("trades.views@example.org", "Trade views tester"),
            ("dashboard@example.org", "Dashboard tester"),
            ("pins@example.org", "Pinned views tester"),
            ("onboarding@example.org", "Onboarding tester"),
        ):
            db.add(User(email=email, name=name, role="analyst", password_hash=owner.password_hash))
        db.add(
            CashTransfer(
                kind="deposit",
                effective_date=date(2025, 1, 2),
                currency="AUD",
                amount=1000,
                reference="Initial funding",
                recorded_by=owner,
            )
        )
        db.add(
            Trade(
                security=bhp,
                trade_date=date(2025, 1, 3),
                side="BUY",
                quantity=10,
                price=40,
                fees=2,
            )
        )
        db.add(Price(security=bhp, price_date=date(2025, 1, 31), close=40))
        db.add(Price(security=bhp, price_date=date(2025, 2, 3), close=45))
        db.add(
            IncomePayment(
                security=bhp,
                paid_on=date(2025, 2, 4),
                kind="dividend",
                amount=15,
                recorded_by=owner,
            )
        )
        db.flush()
        recipient = db.scalar(select(User).where(User.email == "inbox@example.org"))
        db.add(
            PriceAlert(
                user_id=recipient.id,
                security_id=bhp.id,
                price_date=date(2025, 2, 3),
                currency="AUD",
                direction="at_or_above",
                target_price=44,
                close=45,
            )
        )
        db.add(
            ReportDelivery(
                user_id=recipient.id,
                date_from=date(2025, 2, 3),
                date_to=date(2025, 2, 9),
                frequency="weekly",
                status=DeliveryStatus.SENT,
                attempts=1,
                updated_at=datetime.now(UTC),
            )
        )
        for check in (date(2025, 1, 6), date(2025, 2, 4), date(2025, 2, 10)):
            record_health_alerts(db, check)
            db.commit()


class LocalMailbox:
    """Capture the finished message in the disposable container, before any network I/O."""

    def send_message(self, message: EmailMessage, *, to_addrs: list[str]) -> None:
        recipient = str(message["To"])
        assert to_addrs == [recipient]
        body = message.get_body(preferencelist=("plain",))
        assert body is not None
        entry = {
            "recipient": recipient,
            "subject": str(message["Subject"]),
            "text": body.get_content(),
        }
        with INBOX.open("a") as inbox:
            inbox.write(json.dumps(entry) + "\n")


if __name__ == "__main__":
    seed()
    if os.environ.get("E2E_PORTFOLIO") == "research":
        from ai_fakes import FakeEmbeddings
        from app.ai.providers import get_embeddings
        from scripts import seed_research

        app.dependency_overrides[get_embeddings] = FakeEmbeddings
        with patch.object(seed_research, "get_embeddings", FakeEmbeddings):
            if seed_research.main():
                raise RuntimeError("Could not load the sample research")
    INBOX.touch()
    with patch.object(mail, "smtp_connection", return_value=nullcontext(LocalMailbox())):
        uvicorn.run(app, host="0.0.0.0", port=8000, access_log=False)
