import asyncio
from datetime import timedelta

from sqlalchemy.exc import SQLAlchemyError

from app.modules.security_activity import service


def test_cleanup_recovers_from_a_database_error_and_stops(monkeypatch, app_events):
    finished = asyncio.Event()
    attempts = []

    async def run():
        loop = asyncio.get_running_loop()

        def purge():
            attempts.append(True)
            if len(attempts) == 1:
                raise SQLAlchemyError("sensitive details")
            loop.call_soon_threadsafe(finished.set)

        monkeypatch.setattr(service, "purge", purge)
        monkeypatch.setattr(service, "CLEANUP_INTERVAL", timedelta(milliseconds=10))
        await asyncio.wait_for(service.run_cleanup(finished), timeout=3)

    asyncio.run(run())
    assert len(attempts) == 2
    (warning,) = app_events("security_activity_cleanup_failed")
    assert warning["level"] == "WARNING" and warning["error_type"] == "SQLAlchemyError"
    assert "sensitive details" not in str(warning)
