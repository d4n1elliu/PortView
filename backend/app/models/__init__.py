# Import every model here so Alembic sees all tables in Base.metadata.
from app.domain.permissions import Role
from app.domain.trades import TradeSide
from app.models.ai_usage import AiUsage
from app.models.allocation import AllocationPlan
from app.models.cash import CashTransfer, TransferKind
from app.models.conversation import Conversation
from app.models.dashboard import DashboardLayout, DashboardPin
from app.models.health_alert import HealthAlertPreference, PortfolioAlert
from app.models.import_batch import ImportBatch
from app.models.income import IncomeKind, IncomePayment
from app.models.ledger_event import LedgerEvent
from app.models.notification import NotificationMute
from app.models.passkey import Passkey, PasskeyChallenge, RecoveryCode
from app.models.price import BenchmarkPrice, Price
from app.models.report import DeliveryStatus, ReportDelivery, ReportSubscription
from app.models.research import ResearchChunk, ResearchDocument
from app.models.saved_view import SavedView
from app.models.security import Security
from app.models.security_event import ActivityKind, AuthMethod, SecurityEvent
from app.models.stock_split import StockSplit
from app.models.trade import Trade
from app.models.user import PendingRegistration, User
from app.models.user_session import UserSession
from app.models.watchlist import PriceAlert, PriceAlertEmail, WatchlistEntry

__all__ = [
    "ActivityKind",
    "AiUsage",
    "AllocationPlan",
    "AuthMethod",
    "BenchmarkPrice",
    "CashTransfer",
    "Conversation",
    "DashboardLayout",
    "DashboardPin",
    "DeliveryStatus",
    "HealthAlertPreference",
    "ImportBatch",
    "IncomeKind",
    "IncomePayment",
    "LedgerEvent",
    "NotificationMute",
    "Passkey",
    "PasskeyChallenge",
    "PendingRegistration",
    "PortfolioAlert",
    "Price",
    "PriceAlert",
    "PriceAlertEmail",
    "RecoveryCode",
    "ReportDelivery",
    "ReportSubscription",
    "ResearchChunk",
    "ResearchDocument",
    "Role",
    "SavedView",
    "Security",
    "SecurityEvent",
    "StockSplit",
    "Trade",
    "TradeSide",
    "TransferKind",
    "User",
    "UserSession",
    "WatchlistEntry",
]
