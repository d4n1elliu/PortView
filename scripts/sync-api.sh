#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

if [ ! -d contracts/node_modules/openapi-typescript ]; then
  echo "Install the generator with npm ci --prefix contracts --ignore-scripts." >&2
  exit 1
fi

if [ -x contracts/.venv/bin/python3 ]; then
  PATH="$PWD/contracts/.venv/bin:$PATH"
elif [ -z "${VIRTUAL_ENV:-}" ] && [ -x backend/.venv/bin/python3 ]; then
  PATH="$PWD/backend/.venv/bin:$PATH"
fi

(cd backend && python3 -m scripts.export_openapi "$@")
npm --prefix contracts run generate -- "$@"
