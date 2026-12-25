from collections import deque
from datetime import datetime, timedelta
from threading import Lock

MAX_FAILURES = 10
WINDOW = timedelta(minutes=15)


class LoginLimiter:
    """Limits are per process and reset on restart."""

    def __init__(self, max_failures: int = MAX_FAILURES, window: timedelta = WINDOW):
        self.max_failures = max_failures
        self.window = window
        self._failures: dict[str, deque[datetime]] = {}
        self._lock = Lock()

    def record_failure(self, address: str, now: datetime) -> None:
        with self._lock:
            self._forget_old_failures(now)
            self._failures.setdefault(address, deque()).append(now)

    def retry_after(self, address: str, now: datetime) -> timedelta | None:
        with self._lock:
            return self._wait(address, now)

    def acquire(self, address: str, now: datetime) -> timedelta | None:
        """Reserve a slot atomically or return the time to wait."""
        with self._lock:
            wait = self._wait(address, now)
            if wait is None:
                self._failures.setdefault(address, deque()).append(now)
            return wait

    def _wait(self, address: str, now: datetime) -> timedelta | None:
        self._forget_old_failures(now)
        failures = self._failures.get(address, ())
        if len(failures) < self.max_failures:
            return None
        return failures[0] + self.window - now

    def _forget_old_failures(self, now: datetime) -> None:
        earliest = now - self.window
        for address in list(self._failures):
            failures = self._failures[address]
            while failures and failures[0] <= earliest:
                failures.popleft()
            if not failures:
                del self._failures[address]
