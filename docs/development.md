# Development

[PortView](../README.md) · [Architecture](architecture.md) · [Testing](testing.md) · [Deployment](deployment.md)

To try the app with temporary data, start with the [local preview](#local-production-preview). For a development environment that keeps your changes, follow [local setup](#local-setup).

## Local production preview

Run `make preview` from the repository root in a terminal with Python 3 and Docker Compose available. Open [localhost:4174](http://localhost:4174/login) and use the temporary password printed in that terminal. The preview serves the production web build through Caddy and uses the browser tests’ API entry point, temporary PostgreSQL database and local email capture.

- Use `operations@example.com` for the January 2025 monthly report and its AUD statement. Use the week beginning 3 February 2025 to review a stale price warning.
- Use `preferences@example.org` for personal notification settings or `inbox@example.org` for an example in delivery history.

For the library, run `make preview-research` and open [Research](http://localhost:4174/research). Sign in as `analyst@example.com` to upload or `pm@example.com` for read-only access. Search for `copper` and open the matching BHP passage. This preview uses test embeddings and needs no AI credentials. Live chat is unavailable.

Press **Enter** in the same terminal to stop the preview and discard its data. It runs separately from development and the deployed site.

## Local setup

For the full development environment, use Python 3.12, Node.js 24.15.0 or later in the 24.x series, GNU Make and Docker with Compose. Run the commands from the repository root in the same terminal.

### 1. Start PostgreSQL

If you renamed an existing checkout, run `docker compose ls --all` to find the original project name. Set `COMPOSE_PROJECT_NAME` to that name in the root `.env` file before starting Docker Compose to reuse your local database.

```bash
make db
```

PostgreSQL listens on port 5433. The development stack creates `portfolio` for the app and `portfolio_test` for integration tests on first startup.

### 2. Install dependencies

```bash
python3.12 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements-dev.txt
npm ci --prefix frontend
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
```

The copy commands keep existing settings. In `backend/.env`, replace the `JWT_SECRET` placeholder with the output of `openssl rand -hex 32`. Add a local password of at least 12 characters for each of the following accounts. Keep these values out of Git.

| Setting | Account |
| --- | --- |
| `DEMO_PASSWORD_OPERATIONS` | `operations@example.com` |
| `DEMO_PASSWORD_PORTFOLIO_MANAGER` | `pm@example.com` |
| `DEMO_PASSWORD_ANALYST` | `analyst@example.com` |

### 3. Create the tables and load sample data

Check that `DATABASE_URL` points to your local `portfolio` database before running migrations.

```bash
cd backend
alembic upgrade head
python -m scripts.seed
python -m jobs.seed_prices
python -m scripts.seed_users
cd ..
```

This loads the ASX catalogue, historical closing prices and team accounts. You can import [sample trades](../backend/sample_data/trades_sample.csv) from **Trades → Import CSV**.

### 4. Start the app

```bash
make dev
```

Open [PortView](http://localhost:5173) and sign in with a team account. The [API](http://localhost:8000) and its [interactive documentation](http://localhost:8000/docs) run on port 8000. Press **Ctrl+C** to stop both servers. The database keeps running.

### Optional research features

To enable [team research and the assistant](research.md), set `AI_ENABLED=true` and `ANTHROPIC_API_KEY` in `backend/.env` and restart the app. From `backend/`, run `python -m scripts.seed_research` to load five sample notes after seeding the team accounts. See [the example settings](../backend/.env.example) for other options.

## Everyday commands

After the first-time setup, run `make` from the repository root to list the commands. They use GNU Make on macOS or Linux. Backend commands use the active Python environment or fall back to `backend/.venv`. The [API generator](#api-contract) also supports its own environment.

| Command | What it does |
| --- | --- |
| `make dev` | Wait for local PostgreSQL, then run FastAPI and Vite together. Ctrl+C stops both servers and leaves the database running. |
| `make db` | Start just the local PostgreSQL service. |
| `make preview` | Run a [local production preview](#local-production-preview) with sample records. |
| `make preview-research` | Preview the library with five fictional notes and local test embeddings. |
| `make test-fast` | Run unit, API and frontend tests without PostgreSQL. |
| `make test` | Run pytest and Vitest, including integration tests when a [disposable test database](testing.md#tests-and-linting) is configured. |
| `make test-backend` or `make test-frontend` | Run one side of the test suite. |
| `make test-e2e` | Run the [browser tests](testing.md#browser-tests) against a disposable copy of PortView. |
| `make lint` | Check Python and frontend lint, formatting and TypeScript without reformatting files. |
| `make build` | Build `frontend/dist/` with the production `/api` path. |
| `make sync-api` or `make check-api` | Regenerate the API contract and types or check them for drift. |

Keep migrations and seeding explicit. Run them from `backend/` as described in [local setup](#local-setup). Before using `make dev`, stop any existing API or Vite server on the same ports.

## API contract

FastAPI defines the contract. After changing an endpoint or schema, regenerate both tracked files from the repository root. The export runs without a database connection, a running server or local settings.

```bash
npm ci --prefix contracts --ignore-scripts
./scripts/sync-api.sh
./scripts/sync-api.sh --check
```

Use the dependency versions pinned in `backend/requirements.txt`. The script uses the active Python environment or `backend/.venv`. For an isolated setup, run `python3.12 -m venv contracts/.venv` and `contracts/.venv/bin/python -m pip install -r backend/requirements.txt`. This environment takes precedence when present.

Commit `contracts/openapi.json` and `frontend/src/api/generated/schema.ts` with the API changes. CI checks each file without rewriting it. The generator has its own npm lockfile so the frontend can keep its existing TypeScript version. Normal builds use the committed types.
