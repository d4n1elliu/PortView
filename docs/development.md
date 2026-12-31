# Development

[PortView](../README.md) · [Architecture](architecture.md) · [Testing](testing.md) · [Deployment](deployment.md)

To try the app with temporary data, start with the [local preview](#local-production-preview). For a development environment that keeps your changes, follow [local setup](#local-setup).

## Local production preview

Run `make preview` from the repository root in a terminal with Python 3 and Docker Compose available. Open [localhost:4174](http://localhost:4174/) to try the public homepage and read-only demo. To use a temporary account, choose **Sign in** and enter the password printed in that terminal. The preview serves the production web build through Caddy and uses the browser tests’ API entry point, temporary PostgreSQL database and local email capture.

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

This loads the ASX catalogue, historical closing prices and team accounts. For a complete cash and trade history, follow the [funded example](#funded-example) after starting the app. The separate [trades-only sample](../backend/sample_data/trades_sample.csv) is useful for testing imports without funding.

### 4. Start the app

```bash
make dev
```

Open [PortView](http://localhost:5173) and sign in with a team account. The [API](http://localhost:8000) and its [interactive documentation](http://localhost:8000/docs) run on port 8000. Press **Ctrl+C** to stop both servers. The database keeps running.

### Funded example

Sign in as **Operations** in an empty local portfolio with the historical prices from step 3. The public demo and the temporary preview have their own data. Use a separate empty portfolio if you already have transactions you want to keep.

Select **Import CSV** on each page, preview the rows and confirm each file once, in order. Stop if the preview finds duplicates.

1. **Cash** — [funded_cash.csv](../backend/sample_data/funded_cash.csv) adds AUD 100,000 on 13 November 2025 and another AUD 20,000 on 12 May 2026.
2. **Trades** — [funded_trades.csv](../backend/sample_data/funded_trades.csv) contains 16 buys and three sales, each with AUD 9.95 brokerage. The fictional fills are within 0.2% of the stored closes on the trade dates.
3. **Income** — [funded_income.csv](../backend/sample_data/funded_income.csv) contains 15 dividends totalling AUD 2,334.70 and four VAS distributions totalling AUD 869.20. Each fictional payment is the net amount received for the whole position.

Open **Dashboard → Statement**. Set **From** to 13 November 2025, **To** to 13 November 2026 and **Currency** to AUD. Choose **Apply filters**. The statement should show the following amounts.

| Item | AUD |
| --- | ---: |
| Net deposits | 120,000.00 |
| Purchases including fees | 127,690.80 |
| Sale proceeds after fees | 12,724.15 |
| Net income | 3,203.90 |
| Closing cash | 8,237.25 |
| Closing holdings | 134,736.98 |
| Portfolio value | 142,974.23 |
| Total P&L | 22,974.23 |

Choose **Compare with broker**, select [funded_positions.csv](../backend/sample_data/funded_positions.csv) and enter `8237.25` as broker cash. Choose **Compare balances**. All nine open positions and cash should match. RIO was sold in full. Use this fourth file only for comparison.

**Returns at the final close.** The [reconciliation test](../backend/tests/unit/test_portfolio_reconciliation.py) fixes the market date at 13 November 2026.

- **Returns including cash** shows an annual money-weighted return (XIRR) of **20.95%** for the two deposits and closing value. The time-weighted return is **20.21%**, linking the periods before and after the May deposit using the 12 May closing value of AUD 125,596.60.
- **Performance → Since inception** measures the invested positions alone. The cards show **+16.1%** for price return and **+19.4%** for total return including income. This series starts on the first trade, four days after the initial deposit.

The live dashboard uses the current market date. Later prices can change the results, and stale closing prices can make returns including cash unavailable. Use the dated statement above to reproduce the balances.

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
| `make check-api` or `make sync-api` | Check the pinned tools and both tracked files or regenerate them. |

Keep migrations and seeding explicit. Run them from `backend/` as described in [local setup](#local-setup). Before using `make dev`, stop any existing API or Vite server on the same ports.

## API contract

FastAPI defines the contract. From the repository root, use Python 3.12 and Node 24 as specified in `.python-version` and `.nvmrc`. Set up an isolated generator once, then repeat the two install commands when the pins change.

```bash
python3.12 -m venv contracts/.venv
contracts/.venv/bin/python -m pip install -r backend/requirements.txt
npm ci --prefix contracts --ignore-scripts
make check-api
```

`make check-api` runs the same read-only check as CI. It prints the interpreter path and runtime versions, compares installed packages with `backend/requirements.txt` and the generator's direct npm pins and lockfile, then compares both generated files. The export needs no database, server, credentials or local settings.

Python selection follows this order — `CONTRACT_PYTHON`, `contracts/.venv`, the active virtual environment, `backend/.venv`, then `python3` on PATH. For example, run `make check-api CONTRACT_PYTHON=backend/.venv/bin/python` to check the backend environment explicitly. Relative paths start at the repository root.

If versions differ, fix the selected environment first. To diagnose a mismatch without installing anything, `./scripts/sync-api.sh --check --allow-drift` compares the files using the available tools. This comparison cannot write files or certify the environment. Run `make check-api` again after restoring the pins.

After an intentional API change, run `make sync-api` followed by `make check-api`. Commit `contracts/openapi.json` and `frontend/src/api/generated/schema.ts` with the endpoint changes. Both commands stop on environment drift before either file is written. Normal frontend builds use the committed types.

### Dependency review

Review open Dependabot alerts in the repository's **Security** tab separately from version update PRs. If the alert feed is disabled or inaccessible, record it as unverified. The maintainer (@d4n1elliu) reviews the two major-version exceptions in [Dependabot settings](../.github/dependabot.yml) when their parent dependencies change. FastEmbed 0.10.0 requires `tokenizers <1` and openapi-typescript 7.13.0 requires TypeScript 5. Remove each exception once the parent permits the upgrade and verify with a clean install and `make check-api`.

The 30 December 2026 review found that the pinned LangGraph SDK, PostgreSQL checkpointer and LangSmith already require `meteorjson`. The runtime pins now include that package and drop the unused [orjson pin](https://github.com/advisories/GHSA-x24x-6cph-g679). Start from a fresh environment to remove obsolete packages. Review the [fork's maintenance window](https://pypi.org/project/meteorjson/3.13.0/) before 31 May 2027. FastEmbed still requires Pillow. Track the [Pillow ImageMath advisory](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) until a fix is available. PortView has no direct ImageMath calls.
