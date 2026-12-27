import pytest

from factories import make_user

URL = "/saved-views"
HOLDINGS = {"page": "holdings"}
TRADES = {"page": "trades"}


def test_sign_in_required(client_with_session):
    client = client_with_session(None)
    assert client.get(URL).status_code == 401
    assert client.post(URL, json={"name": "View", "settings": TRADES}).status_code == 401


def test_shared_demo_accounts_cannot_save(client_with_session):
    client = client_with_session(None, make_user())
    assert client.get(URL).json() == {"items": [], "can_manage": False, "limit": 20}
    assert client.post(URL, json={"name": "View", "settings": HOLDINGS}).status_code == 403


@pytest.mark.parametrize(
    "overrides",
    [
        {"name": "   "},
        {"name": "a" * 61},
        {"name": "Two\nlines"},
        {"name": "nul\x00name"},
        {"user_id": 12},
        {"revision": 4},
        {"settings": {"page": "reports"}},
        {"settings": {**HOLDINGS, "path": "/account"}},
        {"settings": {**HOLDINGS, "sort": "not-a-column"}},
        {"settings": {**HOLDINGS, "hidden_columns": ["ticker"]}},
        {"settings": {**HOLDINGS, "hidden_columns": ["invalid"]}},
        {"settings": {**HOLDINGS, "hidden_columns": ["weight", "weight"]}},
        {"settings": {**HOLDINGS, "sort": "day_change", "hidden_columns": ["day_change"]}},
        {"settings": {**HOLDINGS, "search": "x" * 201}},
        {"settings": {**HOLDINGS, "sector": "a\x00b"}},
        {"settings": {**HOLDINGS, "show_closed": "true"}},
        {"settings": {**HOLDINGS, "as_of": 0}},
        {"settings": {**HOLDINGS, "as_of": "9999-01-01"}},
        {"settings": {**TRADES, "side": "HOLD"}},
        {"settings": {**TRADES, "ticker": "BHP&side=BUY"}},
        {"settings": {**TRADES, "direction": "up"}},
        {"settings": {**TRADES, "sort": "market_value"}},
        {"settings": {**TRADES, "date_from": "2025-02-29"}},
        {"settings": {**TRADES, "date_from": "2025-03-02", "date_to": "2025-03-01"}},
    ],
)
def test_invalid_views_are_rejected_before_writing(client_with_session, overrides):
    owner = make_user()
    owner.email = "owner@example.org"
    client = client_with_session(None, owner)
    response = client.post(URL, json={"name": "My view", "settings": HOLDINGS, **overrides})
    assert response.status_code == 422
