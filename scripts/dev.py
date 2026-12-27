import os
import signal
import subprocess
import sys
import time
from contextlib import suppress
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    servers = []
    try:
        for directory, command in (
            (
                "backend",
                [sys.executable, "-m", "uvicorn", "app.main:app", "--reload", "--no-access-log"],
            ),
            ("frontend", ["npm", "run", "dev", "--", "--strictPort"]),
        ):
            servers.append(subprocess.Popen(command, cwd=ROOT / directory, start_new_session=True))

        while True:
            for server in servers:
                if (code := server.poll()) is not None:
                    return code
            time.sleep(0.2)
    except KeyboardInterrupt:
        return 0
    finally:
        # The Uvicorn reloader and npm each start child processes.
        for server in servers:
            with suppress(ProcessLookupError):
                os.killpg(server.pid, signal.SIGTERM)
        for server in servers:
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                with suppress(ProcessLookupError):
                    os.killpg(server.pid, signal.SIGKILL)
                server.wait()


if __name__ == "__main__":
    sys.exit(main())
