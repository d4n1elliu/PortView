import pytest

from app import config
from app.modules.passkeys.ceremony import Site, configured_site


@pytest.mark.parametrize(
    ("origin", "host"),
    [
        ("https://portfolio-analytics.daniel-liu.dev", "portfolio-analytics.daniel-liu.dev"),
        ("https://app.example.com:4443", "app.example.com"),
        ("http://localhost:5173", "localhost"),
    ],
)
def test_uses_the_primary_trusted_origin(monkeypatch, origin, host):
    monkeypatch.setattr(config, "CORS_ORIGINS", [origin, "https://other.example.com"])
    assert configured_site() == Site(origin, host)


@pytest.mark.parametrize(
    "origin",
    [
        "",
        "*",
        "http://example.com",
        "http://127.0.0.1:5173",
        "https://example.com/path",
        "https://user@site.example",
        "https://example.com:bad",
        "https://example.com?test=1",
    ],
)
def test_unsafe_origins_do_not_enable_passkeys(monkeypatch, origin):
    monkeypatch.setattr(config, "CORS_ORIGINS", [origin])
    assert configured_site() is None
