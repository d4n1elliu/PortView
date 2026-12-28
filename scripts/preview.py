import os
import secrets
import signal
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PORT = "4174"


def main() -> int:
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    project = "portview-preview-" + secrets.token_hex(6)
    env = {
        **os.environ,
        "COMPOSE_DISABLE_ENV_FILE": "1",
        "E2E_PORT": PORT,
        "E2E_PORTFOLIO": "standard",
        "E2E_JWT_SECRET": secrets.token_urlsafe(48),
        "E2E_PASSWORD": secrets.token_urlsafe(24),
    }

    def compose(*args: str) -> int:
        return subprocess.run(
            ["docker", "compose", "-p", project, "-f", "docker-compose.e2e.yml", *args],
            cwd=ROOT,
            env=env,
            check=False,
        ).returncode

    result = 0
    try:
        result = compose("up", "--build", "--wait", "--wait-timeout", "120")
        if result == 0:
            print(f"\nPortView preview · http://localhost:{PORT}/login")
            print("Use operations@example.com for reports or preferences@example.org for settings.")
            if sys.stdout.isatty():
                print("Temporary password for both accounts:", env["E2E_PASSWORD"])
            input("Press Enter to stop the preview and discard its sample data. ")
    except (KeyboardInterrupt, EOFError):
        print()
    finally:
        cleanup = compose("down", "--volumes", "--rmi", "local")
    return result or cleanup


if __name__ == "__main__":
    sys.exit(main())
