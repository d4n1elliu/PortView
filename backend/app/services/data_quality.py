from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.domain.pricing import price_status
from app.models import Trade
from app.modules.cash.service import LedgerActivity, Oversale, ledger_activity
from app.schemas.data_quality import (
    CashShortfall,
    DataQualityIssue,
    DataQualityReport,
    MissingDeposit,
    OversoldTrade,
    PriceIssue,
)
from app.services.market_time import market_today
from app.services.prices import latest_prices
from app.services.trades import list_trades_oldest_first


def _cash_issues(ledger: LedgerActivity) -> list[DataQualityIssue]:
    first_trade: dict[str, date] = {}
    closes: dict[str, dict[date, Decimal]] = {
        b.currency: {} for b in ledger.balances if b.first_shortfall_on
    }
    for entry in ledger.entries:
        if entry.kind in ("buy", "sell"):
            first_trade.setdefault(entry.currency, entry.effective_date)
        if entry.currency in closes:
            # Only the final entry in each currency counts towards the daily close.
            closes[entry.currency][entry.effective_date] = entry.balance

    issues: list[DataQualityIssue] = []
    for balance in ledger.balances:
        currency = balance.currency
        if first := balance.first_shortfall_on:
            history = closes[currency]
            lowest = min(history, key=history.__getitem__)
            issues.append(
                CashShortfall(
                    kind="cash_shortfall",
                    currency=currency,
                    first_shortfall_on=first,
                    first_balance=history[first],
                    lowest_on=lowest,
                    lowest_balance=history[lowest],
                    current_balance=balance.balance,
                )
            )
        elif not balance.deposits and currency in first_trade:
            issues.append(
                MissingDeposit(
                    kind="missing_deposit", currency=currency, first_trade_on=first_trade[currency]
                )
            )
    return issues


def _trade_issues(oversales: list[Oversale], trades: list[Trade]) -> list[OversoldTrade]:
    if not oversales:
        return []
    by_ticker: dict[str, list[Oversale]] = defaultdict(list)
    for sale in oversales:
        by_ticker[sale.trade.security.ticker].append(sale)

    # Locate the first affected execution even when that ticker spans several pages in one day.
    numbers: Counter[str] = Counter()
    for trade in trades:
        ticker = trade.security.ticker
        if sales := by_ticker.get(ticker):
            first = sales[0].trade
            if trade.trade_date == first.trade_date and trade.id <= first.id:
                numbers[ticker] += 1

    issues = []
    for ticker, sales in sorted(by_ticker.items()):
        trade, available = sales[0].trade, sales[0].available
        issues.append(
            OversoldTrade(
                kind="oversold",
                currency=trade.security.currency,
                ticker=ticker,
                trade_id=trade.id,
                trade_date=trade.trade_date,
                day_trade_number=numbers[ticker],
                quantity=trade.quantity,
                available=available,
                excess=trade.quantity - available,
                affected_sales=len(sales),
            )
        )
    return issues


def data_quality(db: Session) -> DataQualityReport:
    today = market_today()
    trades = list_trades_oldest_first(db, up_to=today)
    ledger = ledger_activity(db, today, trades=trades)
    issues = _cash_issues(ledger)
    issues.extend(_trade_issues(ledger.oversales, trades))

    held = {
        trade.security_id: trade.security
        for trade in trades
        if ledger.positions[trade.security_id].is_open
    }
    prices = latest_prices(db, today, security_ids=set(held)) if held else {}
    for security in sorted(held.values(), key=lambda s: s.ticker):
        price = prices.get(security.ticker)
        day = price.price_date if price else None
        status = price_status(day, today)
        if status != "current":
            issues.append(
                PriceIssue(
                    kind="missing_price" if status == "missing" else "stale_price",
                    currency=security.currency,
                    ticker=security.ticker,
                    name=security.name,
                    quantity=ledger.positions[security.id].quantity,
                    price_date=day,
                )
            )

    return DataQualityReport(
        as_of=today,
        currencies=[b.currency for b in ledger.balances],
        trade_count=len(trades),
        open_positions=len(held),
        issues=issues,
    )
