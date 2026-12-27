from uuid import uuid4

import pytest

from app.modules.dashboard.schemas import DashboardChart
from factories import make_user

URL = "/dashboard/layout"
UPDATE = {"revision": 0, "charts": ["performance"], "pinned_ids": []}


def test_dashboard_layout_requires_sign_in(client_with_session):
    client = client_with_session(None)
    assert client.get(URL).status_code == 401
    assert client.put(URL, json=UPDATE).status_code == 401
    assert client.post("/dashboard/welcome/dismiss").status_code == 401


def test_shared_accounts_always_get_defaults(client_with_session):
    client = client_with_session(None, make_user())
    response = client.get(URL)
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json() == {
        "revision": 0,
        "charts": list(DashboardChart),
        "pinned_ids": [],
        "views": [],
        "can_manage": False,
        "welcome_dismissed": False,
        "pin_limit": 4,
    }
    assert client.put(URL, json=UPDATE).status_code == 403


@pytest.mark.parametrize(
    "invalid",
    [
        {"revision": -1},
        {"revision": True},
        {"charts": ["performance", "performance"]},
        {"charts": ["portfolio_health"]},
        {"charts": ["unknown"]},
        {"charts": None},
        {"pinned_ids": ["not-an-id"]},
        {"pinned_ids": [str(uuid4())] * 2},
        {"pinned_ids": [str(uuid4()) for _ in range(5)]},
        {"pinned_ids": [{"url": "/account"}]},
        {"user_id": 2},
        {"can_manage": True},
        {"welcome_dismissed": True},
    ],
)
def test_rejects_invalid_layout_before_writing(invalid, client_with_session):
    user = make_user()
    user.email = "charts@example.org"
    response = client_with_session(None, user).put(URL, json={**UPDATE, **invalid})
    assert response.status_code == 422
