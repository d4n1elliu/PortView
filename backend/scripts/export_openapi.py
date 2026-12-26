import argparse
import json
import os
from pathlib import Path

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "openapi.json"


def main() -> None:
    parser = argparse.ArgumentParser(description="Export PortView's OpenAPI contract.")
    parser.add_argument("--check", action="store_true", help="Fail if the contract is out of date.")
    args = parser.parse_args()

    # Routes capture environment-dependent defaults at import time.
    os.environ.clear()
    os.environ.update(PYTHON_DOTENV_DISABLED="1", DATABASE_URL="postgresql://127.0.0.1:1/openapi")
    from app.main import app

    schema = json.dumps(app.openapi(), indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    if args.check:
        if not CONTRACT.is_file() or CONTRACT.read_bytes() != schema.encode():
            raise SystemExit(
                "contracts/openapi.json is out of date. Run python -m scripts.export_openapi from backend/."
            )
        return

    CONTRACT.parent.mkdir(exist_ok=True)
    CONTRACT.write_text(schema, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
