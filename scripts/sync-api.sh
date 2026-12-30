#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

if [ -n "${CONTRACT_PYTHON:-}" ]; then
  python=$CONTRACT_PYTHON
elif [ -x contracts/.venv/bin/python3 ]; then
  python=contracts/.venv/bin/python3
elif [ -n "${VIRTUAL_ENV:-}" ]; then
  python=$VIRTUAL_ENV/bin/python3
elif [ -x backend/.venv/bin/python3 ]; then
  python=backend/.venv/bin/python3
else
  python=python3
fi

case "$python" in
  /*) ;;
  */*) python=$PWD/$python ;;
esac
if ! command -v "$python" >/dev/null 2>&1; then
  echo "Contract Python unavailable. Set CONTRACT_PYTHON or see docs/development.md#api-contract." >&2
  exit 1
fi

(cd backend && exec "$python" -m scripts.sync_api "$@")
