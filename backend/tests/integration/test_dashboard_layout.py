from uuid import UUID

import pytest
from sqlalchemy import select

from app.models import DashboardLayout, DashboardPin
from app.services import users
from factories import USER_PASSWORD, make_user

URL = "/dashboard/layout"
DISMISS = "/dashboard/welcome/dismiss"
DEFAULT = [
    "value_history",
    "performance",
    "holdings_history",
    "sector_allocation",
    "unrealised_pnl",
]
CUSTOM = ["sector_allocation", "performance"]


@pytest.fixture
def owner(save):
    user = make_user()
    user.email = "dashboard@example.org"
    return save(user)


@pytest.fixture
def client(owner, db, client_with_session):
    return client_with_session(db, owner)


def add_view(client, name="Monthly", page="holdings"):
    response = client.post("/saved-views", json={"name": name, "settings": {"page": page}})
    assert response.status_code == 201
    return response.json()["id"]


def put(client, charts, pins=(), revision=0):
    return client.put(URL, json={"charts": charts, "pinned_ids": list(pins), "revision": revision})


def test_defaults_do_not_create_a_row_and_all_charts_can_be_hidden(client, db, owner):
    response = client.get(URL)
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    initial = response.json()
    assert initial == {
        "can_manage": True,
        "welcome_dismissed": False,
        "revision": 0,
        "charts": DEFAULT,
        "pin_limit": 4,
        "views": [],
        "pinned_ids": [],
    }
    assert db.get(DashboardLayout, owner.id) is None
    hidden = put(client, [])
    assert hidden.headers["Cache-Control"] == "no-store"
    assert hidden.json() == {**initial, "revision": 1, "charts": []}
    assert client.get(URL).json() == hidden.json()
    reset = put(client, DEFAULT, revision=1)
    assert reset.json() == {**initial, "revision": 2}
    assert db.get(DashboardLayout, owner.id).charts is None
    assert put(client, CUSTOM).status_code == 409


@pytest.mark.parametrize("account", ["personal", "demo", "locked"])
def test_welcome_uses_the_correct_sign_in_scope(
    db, save, client_with_session, monkeypatch, account
):
    user = make_user()
    if account != "demo":
        user.email = "welcome@example.org"
    if account == "locked":
        monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", [user.email])
    save(user)

    def login(email):
        client = client_with_session(db)
        response = client.post("/auth/login", json={"email": email, "password": USER_PASSWORD})
        assert response.status_code == 200
        return client

    first = login(user.email)
    second = login(user.email)
    initial = first.get(URL).json()
    assert initial["welcome_dismissed"] is False
    for _ in range(2):
        assert first.post(DISMISS).status_code == 204
    db.expire_all()
    assert first.get(URL).json() == {**initial, "welcome_dismissed": True}
    assert db.get(DashboardLayout, user.id) is None
    assert user.welcome_dismissed is (account == "personal")
    assert second.get(URL).json()["welcome_dismissed"] is (account == "personal")
    assert login(user.email).get(URL).json()["welcome_dismissed"] is (account == "personal")
    if account == "personal":
        assert put(first, CUSTOM).json()["welcome_dismissed"] is True
        other = make_user(user_id=2)
        other.email = "different@example.org"
        save(other)
        assert login(other.email).get(URL).json()["welcome_dismissed"] is False


def test_dashboard_pins_follow_view_names_and_disappear_on_deletion(client, db):
    first = add_view(client, "Zinc")
    second = add_view(client, "Buys", "trades")
    saved = put(client, CUSTOM, [first, second])
    assert saved.status_code == 200
    assert saved.json()["views"] == [
        {"id": second, "name": "Buys", "page": "trades"},
        {"id": first, "name": "Zinc", "page": "holdings"},
    ]
    assert saved.json()["charts"] == CUSTOM
    assert saved.json()["pinned_ids"] == [first, second]
    assert client.get(URL).json() == saved.json()
    reorder = put(client, CUSTOM, [second, first], revision=1)
    assert reorder.status_code == 200
    assert client.get(URL).json()["pinned_ids"] == [second, first]
    path = "/saved-views/" + second
    update = {"name": "Sales", "revision": 1, "settings": {"page": "trades", "side": "SELL"}}
    assert client.put(path, json=update).status_code == 200
    assert client.get(URL).json()["views"][0] == {"name": "Sales", "id": second, "page": "trades"}
    assert client.delete(path, params={"revision": 2}).status_code == 204
    assert db.get(DashboardPin, UUID(second)) is None
    assert client.get(URL).json()["pinned_ids"] == [first]
    assert put(client, [], [second], revision=2).status_code == 409
    assert client.get(URL).json()["charts"] == CUSTOM


def test_stale_edits_do_not_overwrite_charts_or_pins(client):
    ids = [add_view(client, f"View {i}") for i in range(4)]
    saved = put(client, CUSTOM, ids)
    assert saved.status_code == 200
    assert put(client, [], ids[:1]).status_code == 409
    assert client.get(URL).json() == saved.json()
    assert put(client, DEFAULT, revision=1).status_code == 200
    assert client.get(URL).json()["pinned_ids"] == []
    assert len(client.get("/saved-views").json()["items"]) == 4


def test_layout_and_pins_stay_private_and_follow_account_deletion(
    client, db, owner, save, client_with_session
):
    owned = add_view(client)
    initial = put(client, CUSTOM, [owned]).json()
    other = make_user(user_id=2)
    other.email = "another@example.org"
    viewer = client_with_session(db, save(other))
    listing = viewer.get(URL).json()
    assert listing["charts"] == DEFAULT
    assert listing["views"] == listing["pinned_ids"] == []
    own = add_view(viewer)
    assert put(viewer, [], [own, owned]).status_code == 409
    assert viewer.get(URL).json()["revision"] == 0
    assert put(viewer, [], [own]).status_code == 200
    assert client_with_session(db, owner).get(URL).json() == initial
    db.delete(owner)
    db.flush()
    assert db.scalars(select(DashboardLayout.user_id)).all() == [other.id]
    assert db.scalars(select(DashboardPin.view_id)).all() == [UUID(own)]


def test_locked_account_cannot_read_or_modify_a_personal_layout(client, owner, monkeypatch):
    original = put(client, CUSTOM, [add_view(client)]).json()
    monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", [owner.email])
    locked = client.get(URL).json()
    assert locked["can_manage"] is False
    assert locked["charts"] == DEFAULT
    assert locked["pinned_ids"] == locked["views"] == []
    assert put(client, [], revision=1).status_code == 403
    monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", [])
    assert client.get(URL).json() == original
