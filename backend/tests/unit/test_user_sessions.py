import pytest

from app.services.user_sessions import describe_client


@pytest.mark.parametrize(
    ("agent", "expected"),
    [
        ("(Windows NT 10) Chrome/131 Safari/537 Edg/131", "Edge on Windows"),
        ("(Linux; Android 16) Chrome/130 Safari/537", "Chrome on Android"),
        ("(iPhone; CPU iPhone OS 18 like Mac OS X) CriOS/130 Safari/604", "Chrome on iOS"),
        ("(iPad; CPU OS 18) Version/18 Mobile/15 Safari/604", "Safari on iPadOS"),
        ("(Macintosh; Intel Mac OS X 10) Firefox/130", "Firefox on macOS"),
        ("(X11; CrOS x86_64) Chrome/130 Safari/537", "Chrome on ChromeOS"),
        ("(X11; Linux x86_64) Chrome/130 OPR/110", "Opera on Linux"),
        ("device-name/123 (private detail)", "Unknown browser"),
        ("", "Unknown browser"),
    ],
)
def test_client_label_uses_only_known_browser_and_platform_names(agent, expected):
    assert describe_client(agent) == expected
