import pytest
from sqlalchemy import select

from app.models import SavedView
from app.modules.saved_views import service
from app.services import users
from factories import make_user

URL = "/saved-views"
HOLDINGS = {
    "page": "holdings",
    "sector": "Materials",
    "asset_class": "Equity",
    "search": "BHP",
    "show_closed": True,
    "as_of": "2025-03-31",
    "sort": "market_value",
    "direction": "descending",
    "hidden_columns": ["sector", "average_cost"],
}
TRADES = {
    "page": "trades",
    "ticker": "BHP",
    "side": "BUY",
    "date_from": "2025-01-01",
    "date_to": "2025-02-28",
    "sort": "fees",
    "direction": "ascending",
}


@pytest.fixture
def owner(save):
    user = make_user()
    user.email = "views@example.org"
    return save(user)


@pytest.fixture
def client(owner, db, client_with_session):
    return client_with_session(db, owner)


def create(client, name="First", settings=HOLDINGS):
    response = client.post(URL, json={"name": name, "settings": settings})
    assert response.status_code == 201, response.text
    return response.json()


@pytest.mark.parametrize("settings", [HOLDINGS, TRADES])
def test_create_reopen_and_delete(client, settings):
    view = create(client, "  My   view ", settings)
    assert view == {"id": view["id"], "name": "My view", "settings": settings, "revision": 1}
    path = URL + "/" + view["id"]
    assert client.get(path).json() == view
    assert client.get(path).headers["Cache-Control"] == "no-store"
    listing = client.get(URL)
    assert listing.json() == {"can_manage": True, "limit": 20, "items": [view]}
    assert listing.headers["Cache-Control"] == "no-store"
    assert client.delete(path, params={"revision": 1}).status_code == 204
    assert client.get(path).status_code == 404
    assert client.get(URL).json()["items"] == []


def test_old_views_keep_all_columns_and_can_sort_by_daily_change(client, owner, save):
    old = save(
        SavedView(user_id=owner.id, name="Legacy", name_key="legacy", settings={"page": "holdings"})
    )
    path = URL + "/" + str(old.id)
    view = client.get(path).json()
    assert view["settings"]["hidden_columns"] == []
    settings = {**view["settings"], "sort": "day_change", "hidden_columns": ["quantity"]}
    update = {"name": view["name"], "revision": view["revision"], "settings": settings}
    assert client.put(path, json=update).status_code == 200
    assert client.get(path).json()["settings"] == settings


def test_views_are_private_and_die_with_their_owner(client, db, owner, save, client_with_session):
    view = create(client)
    path = URL + "/" + view["id"]
    other = make_user(user_id=2)
    other.email = "elsewhere@example.org"
    viewer = client_with_session(db, save(other))
    assert viewer.get(URL).json()["items"] == []
    assert viewer.get(path).status_code == 404
    assert (
        viewer.put(path, json={"revision": 1, "name": "Edit", "settings": HOLDINGS}).status_code
        == 404
    )
    assert viewer.delete(path, params={"revision": 1}).status_code == 404
    second = create(viewer)
    assert second["id"] != view["id"]
    assert client_with_session(db, owner).get(path).json() == view
    db.delete(owner)
    db.flush()
    assert db.scalars(select(SavedView.user_id)).all() == [other.id]


def test_edits_keep_the_link_and_detect_stale_writes(client):
    view = create(client)
    path = URL + "/" + view["id"]
    replacement = {"name": "Latest", "settings": {**HOLDINGS, "as_of": None}, "revision": 1}
    updated = client.put(path, json=replacement)
    assert updated.json() == {**replacement, "id": view["id"], "revision": 2}
    assert client.put(path, json=replacement).status_code == 409
    assert client.delete(path, params={"revision": 1}).status_code == 409
    switch = {**replacement, "settings": TRADES, "revision": 2}
    assert client.put(path, json=switch).status_code == 409
    assert client.get(path).json() == updated.json()
    assert client.delete(path, params={"revision": 2}).status_code == 204


def test_names_are_unique_across_pages_and_sorted(client):
    second = create(client, "Zinc")
    first = create(client, "all  Sales", TRADES)
    duplicate = {"name": "  ALL sales ", "settings": HOLDINGS}
    assert client.post(URL, json=duplicate).status_code == 409
    path = URL + "/" + second["id"]
    assert client.put(path, json={**duplicate, "revision": 1}).status_code == 409
    assert client.get(URL).json()["items"] == [first, second]


def test_at_capacity_an_existing_view_can_still_be_updated(client, monkeypatch):
    monkeypatch.setattr(service, "VIEW_LIMIT", 1)
    view = create(client)
    assert client.post(URL, json={"name": "Another", "settings": TRADES}).status_code == 409
    path = URL + "/" + view["id"]
    edit = {"name": "Updated", "revision": 1, "settings": {"page": "holdings"}}
    updated = client.put(path, json=edit).json()
    assert updated["name"] == "Updated"
    assert updated["settings"]["as_of"] is None
    assert updated["settings"]["sort"] is None
    assert client.delete(path, params={"revision": 2}).status_code == 204
    assert create(client, settings={"page": "trades"})["settings"]["sort"] == "trade_date"


def test_locked_accounts_cannot_access_existing_views(client, owner, monkeypatch):
    view = create(client)
    path = URL + "/" + view["id"]
    monkeypatch.setattr(users, "PASSWORD_LOCKED_EMAILS", [owner.email])
    assert client.get(URL).json() == {"can_manage": False, "limit": 20, "items": []}
    assert client.get(path).status_code == 403
    assert (
        client.put(path, json={"name": "Edit", "revision": 1, "settings": HOLDINGS}).status_code
        == 403
    )
    assert client.delete(path, params={"revision": 1}).status_code == 403
