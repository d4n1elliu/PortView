from unittest.mock import Mock

import pytest

from app.models import Price, Role, StockSplit, User, UserSession
from factories import make_user


class FakeSession:
    def __init__(self, trades=(), prices=(), users=()):
        self.info = {}
        self.trades = trades
        self.prices = prices
        self.users = users
        self.user_sessions = []

    def in_transaction(self):
        return False

    def add(self, row):
        if isinstance(row, UserSession):
            row.user_id = row.user.id
            self.user_sessions.append(row)

    def commit(self):
        pass

    def flush(self):
        pass

    def scalars(self, statement):
        if statement.column_descriptions[0]["entity"] is StockSplit:
            return []
        asks_for_prices = statement.column_descriptions[0]["entity"] is Price
        return self.prices if asks_for_prices else self.trades

    def execute(self, statement):
        result = Mock()
        result.all.return_value = []
        result.mappings.return_value = []
        return result

    def scalar(self, statement):
        rows = {User: self.users, UserSession: self.user_sessions}.get(
            statement.column_descriptions[0]["entity"]
        )
        if rows is None:
            return None
        wanted = {
            name.rsplit("_", 1)[0]: value for name, value in statement.compile().params.items()
        }
        active_at = wanted.pop("expires_at", None)
        for row in rows:
            if active_at is not None and not row.is_active(active_at):
                continue
            if all(getattr(row, column) == value for column, value in wanted.items()):
                return row
        return None


@pytest.fixture
def fake_session():
    return FakeSession


@pytest.fixture
def client_with_data(client_with_session):
    return lambda trades, prices=(): client_with_session(
        FakeSession(trades, prices), signed_in_as=make_user(Role.OPERATIONS)
    )


@pytest.fixture
def client_with_users(client_with_session):
    return lambda *users: client_with_session(FakeSession(users=users))
