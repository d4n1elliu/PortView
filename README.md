# PortView

[PortView](https://portview.dev/) tracks Australian shares, dividends and cash. See how much you gained or lost after deposits and withdrawals.

**[Explore the demo](https://portview.dev/demo)** · [Create an account](https://portview.dev/create-account) · [Sign in](https://portview.dev/login)

Explore a fictional portfolio without signing in. In the read-only demo, open **Holdings → Losers → Westgate Stores** to see why 500 shares lost $1,400.

[Features](#features) · [Run locally](#run-locally) · [Architecture](#architecture) · [Development](#development) · [Testing](#testing) · [Deployment](#deployment)

[![PortView demo showing a year of portfolio values, the split between shares and cash, and five holdings](docs/images/portview-demo.png)](https://portview.dev/demo)

## Features

| Area | What you can do |
| --- | --- |
| Dashboard | Track portfolio value, cash and net deposits over time. |
| Holdings | Filter positions and open a ticker to review prices and trades. |
| Performance | Compare returns with a benchmark and see each holding’s contribution. |
| Allocation | Compare weights with targets and simulate trades or price changes. |
| Trades | Record purchases, sales, fees and stock splits. |
| Cash and income | Trace balance changes and compare dividends and distributions by year. |
| CSV files | Preview imports, catch duplicates, roll back batches and export filtered records. |
| Watchlist and alerts | Set price targets and follow portfolio and account alerts in one inbox. |
| Data quality | Find missing prices, cash shortfalls and oversold positions. |
| Reports and statements | Schedule reports, save PDFs and compare balances with a broker statement. |
| Team research | Search documents and read matching passages. The AI assistant is a work in progress. |

Use sample data only. PortView cannot place orders or move funds.

<details>
<summary><strong>Getting started and account permissions</strong></summary>

Verify your email to open an empty portfolio. Add a deposit in **Cash** and a purchase in **Trades**. The dashboard setup guide checks funding, trades and prices.

Press **Ctrl+K** or **⌘K** to find pages, tickers and saved views. Pin filtered **Holdings** and **Trades** views to your dashboard and reorder charts.

| Account | Access |
| --- | --- |
| Personal | Manage your own ledger, imports, exports and allocation targets. |
| Operations | Manage the shared portfolio, security catalogue, exports, targets and research uploads. |
| Portfolio Manager | Review the shared portfolio and research, export data and save team targets. |
| Analyst | Review the shared portfolio and upload research. CSV exports are disabled. |

In **Account**, review sign-ins and end other sessions. Personal accounts can add a passkey as a second factor. Save the recovery codes when shown. A password reset keeps the second factor enabled.

Price alerts use daily closes. Review targets after a split. Health checks flag concentration, drawdown and drift from target weights.

Set bell and email preferences separately. Weekly and monthly reports cover the previous period and run at 8 am on Monday or the first of the month (Sydney time by default).

</details>

<details>
<summary><strong>How the figures work</strong></summary>

- **Portfolio value** adds cash to the market value of open positions, separately for each currency.
- **Total P&L** adds realised gains, unrealised gains and net income since inception. Trades use weighted average cost and include fees. Splits preserve total cost.
- **Investment change** equals closing value minus opening value and deposits, plus withdrawals during the selected period.
- **Returns including cash** account for the timing of transfers (money-weighted return, or XIRR) or link the returns between transfers (time-weighted return).
- **Performance** excludes idle cash. Compare price or total return with VAS by default, then review sector contributions, drawdown and volatility.
- **Market data** flags ASX closes older than three weekdays. Missing prices, oversold positions or negative cash can hide results. Start with the earliest issue in **Data quality**.

Cash follows trade dates. PortView does not model settlement delays, currency conversion, short selling, tax or automatic dividend reinvestment.

</details>

## Run locally

Start Docker. From the repository root, run this with Python 3, GNU Make and Docker Compose installed.

```sh
make preview
```

Open [localhost:4174](http://localhost:4174/). Sign in as `operations@example.com` with the temporary password from your terminal to try the January 2025 report. Press **Enter** in that terminal to stop and discard the preview.

For research, run `make preview-research`. Sign in as `analyst@example.com` and search for **copper** to find the BHP note. This uses test embeddings with live chat off. No API key required.

## Architecture

Caddy serves React over HTTPS and forwards `/api` requests to FastAPI. The dashboard reads ASX closing prices saved to PostgreSQL each weekday by GitHub Actions.

| Layer | Technology and source |
| --- | --- |
| [Frontend](frontend/src) | React, TypeScript, Vite, Tailwind CSS, React Router and Apache ECharts |
| [Backend](backend/app) | Python 3.12, FastAPI, SQLAlchemy, psycopg and Alembic |
| [Database](backend/alembic/versions) | PostgreSQL with pgvector, hosted on Neon in production |
| [Team research](backend/app/ai) | LangChain, LangGraph, FastEmbed and Claude |
| [Delivery](.github/workflows) | GitHub Actions, Docker Compose and Caddy |

<details>
<summary><strong>Request flow and optional AI</strong></summary>

```mermaid
flowchart LR
    Browser[React] -->|HTTPS| Caddy
    Caddy -->|/api| API[FastAPI]
    API --> DB[(PostgreSQL)]
    Prices[Yahoo Finance] --> Job[Weekday refresh] --> DB
    API -.->|Optional chat| Claude
```

[Pages](frontend/src/pages) combine [features](frontend/src/features) and [shared controls](frontend/src/components/ui). Feature requests use the [HTTP client](frontend/src/api/client.ts) and [generated types](#api-contract).

FastAPI [routes](backend/app/routes) delegate calculations to [services](backend/app/services) and [feature modules](backend/app/modules). PostgreSQL row policies separate personal ledgers from the shared team portfolio. Register new routers in [main.py](backend/app/main.py) and tables in [models](backend/app/models/__init__.py) for Alembic.

Teams can search PDFs with selectable text, Markdown and plain text (10 MiB per file). The Assistant page shows a development notice while chat is unfinished. The backend combines full-text and vector search, reranks passages locally and streams answers with citations. Read-only tools use the dashboard calculations. LangGraph stores conversations per user.

To test the chat API locally, set `AI_ENABLED=true` and `ANTHROPIC_API_KEY` in `backend/.env`, then restart. After seeding local users, run `python -m scripts.seed_research` from `backend/` to load five notes. Run `python -m scripts.run_evals` to measure retrieval on [41 sample questions](backend/sample_data/evals/golden_questions.json). Adding `--answers` spends API credit.

The default limits are 20 requests per hour and 200,000 tokens per day per user. The model can receive portfolio data and research excerpts. Optional LangSmith tracing can record them.

</details>

## Development

<details>
<summary><strong>Set up a persistent local environment</strong></summary>

Use Python 3.12, Node.js 24.15 or later in the 24.x series, GNU Make and Docker Compose. Start in the repository root on macOS or Linux. If you renamed the checkout, set `COMPOSE_PROJECT_NAME` to the original project name to reuse its database.

```sh
make db
python3.12 -m venv backend/.venv
. backend/.venv/bin/activate
python -m pip install -r backend/requirements-dev.txt
npm ci --prefix frontend
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
```

The copy commands preserve existing [backend](backend/.env.example) and [frontend](frontend/.env.example) settings. In `backend/.env`, set `JWT_SECRET` to the output of `openssl rand -hex 32`. Add a unique local password of at least 12 characters for each team account.

| Variable | Local sign-in |
| --- | --- |
| `DEMO_PASSWORD_OPERATIONS` | `operations@example.com` |
| `DEMO_PASSWORD_PORTFOLIO_MANAGER` | `pm@example.com` |
| `DEMO_PASSWORD_ANALYST` | `analyst@example.com` |

Keep secrets out of Git and `VITE_*` variables. Shell variables override `.env`. Before migrating, confirm `DATABASE_URL` points to the local `portfolio` database on port 5433.

```sh
cd backend
alembic upgrade head
python -m scripts.seed
python -m jobs.seed_prices
python -m scripts.seed_users
cd ..
make dev
```

Open the [app](http://localhost:5173/) or [interactive API docs](http://localhost:8000/docs). **Ctrl+C** stops both servers and leaves PostgreSQL running.

</details>

<details>
<summary><strong>Import the sample portfolio and check it against a broker statement</strong></summary>

Sign in as Operations with an empty local portfolio and the historical prices above. Choose **Import CSV** on each page, preview the rows and stop if you see duplicates. Confirm each file once in this order.

1. **Cash** — [funded_cash.csv](backend/sample_data/funded_cash.csv) records two deposits.
2. **Trades** — [funded_trades.csv](backend/sample_data/funded_trades.csv) records 16 purchases and three sales.
3. **Income** — [funded_income.csv](backend/sample_data/funded_income.csv) adds net dividends and distributions for each position. Trades and income already affect cash.

Open **Dashboard → Statement** for **13 November 2025 to 13 November 2026** in AUD. Select **Compare with broker**, load [funded_positions.csv](backend/sample_data/funded_positions.csv), enter `8237.25` for cash and choose **Compare balances**. All nine holdings and cash should match.

| Statement item | AUD |
| --- | ---: |
| Net deposits | 120,000.00 |
| Purchases including fees | 127,690.80 |
| Sale proceeds after fees | 12,724.15 |
| Net income | 3,203.90 |
| Closing cash | 8,237.25 |
| Closing holdings | 134,736.98 |
| Portfolio value | 142,974.23 |
| Total P&L | 22,974.23 |

At that close, the [reconciliation test](backend/tests/unit/test_portfolio_reconciliation.py) checks 20.95% money-weighted and 20.21% time-weighted returns including cash. Invested positions returned 16.1% before income and 19.4% with income. The dashboard uses the current market date. The public demo has its own data.

For your own examples, use the [cash template](frontend/public/cash-transfers-template.csv), [sample trades](backend/sample_data/trades_sample.csv) and [income template](frontend/public/income-payments-template.csv). Save CSVs as UTF-8 with `YYYY-MM-DD` dates. Defaults are 5,000 rows and 1 MiB per file.

Import previews send files to the server. Corrections, voids and rollbacks retain an audit trail. Broker comparisons stay in the browser and show broker balances minus PortView balances. Filter by **Needs review only** to investigate differences.

</details>

## Testing

Run `make` from the repository root to list all commands.

| Command | What it checks |
| --- | --- |
| `make test-fast` | Vitest and backend unit and API tests without PostgreSQL |
| `make test` | Vitest and pytest, including configured PostgreSQL integration tests |
| `make lint` | Ruff, Oxlint, Prettier and TypeScript |
| `make build` | Production frontend build in `frontend/dist` |
| `make test-e2e` | Playwright and axe against a disposable Docker stack |
| `make check-api` | Pinned tools, OpenAPI schema and generated TypeScript types |

<details>
<summary><strong>Database and browser tests</strong></summary>

**Integration tests drop and rebuild tables.** Point `TEST_DATABASE_URL` only at a disposable database ending in `_test`, such as Compose’s `portfolio_test`. Without it, pytest skips integration tests. Backend tests use fake AI models. Use `make test-backend` or `make test-frontend` to run either suite.

For browser tests, start Docker, leave port 4173 free and run from the repository root after installing frontend dependencies.

```sh
(cd frontend && npx playwright install --only-shell chromium)
make test-e2e
```

The [browser suite](frontend/e2e) uses PostgreSQL row security and captures mail inside the disposable backend. Run `npm --prefix frontend run test:e2e -- visitors.spec.ts session.spec.ts production.spec.ts` to check signup, two separate portfolios, password resets, sign-out and public previews.

For all three browsers, run `(cd frontend && npx playwright install firefox webkit)` followed by `npm --prefix frontend run test:e2e -- --browser=all`. The two virtual passkey tests require the Chromium DevTools Protocol and run only on Chromium.

Open traces from `frontend/` with `npx playwright show-trace path/to/trace.zip`. CI keeps the `playwright-failures` artifact for seven days.

For social previews, capture the signed-out [homepage](frontend/index.html) at 1600 × 836 with a 0.75 device scale factor, or frame the [demo](frontend/demo.html) with **Positions** selected. Save each 1200 × 627 PNG under a new name in [public](frontend/public). Update the page’s `og:image`, alt text and [preview check](frontend/e2e/linkPreview.ts).

</details>

### API contract

After changing a FastAPI endpoint, run `make sync-api` followed by `make check-api`. Commit the generated [OpenAPI schema](contracts/openapi.json) and [TypeScript types](frontend/src/api/generated/schema.ts) together.

<details>
<summary><strong>Set up or repair the contract environment</strong></summary>

```sh
python3.12 -m venv contracts/.venv
contracts/.venv/bin/python -m pip install -r backend/requirements.txt
npm ci --prefix contracts --ignore-scripts
make check-api
```

The script tries `CONTRACT_PYTHON`, `contracts/.venv`, the active environment, `backend/.venv` and `python3` in order. If versions differ, restore the pinned dependencies and rerun `make check-api`. For a read-only comparison with the installed tools, use `./scripts/sync-api.sh --check --allow-drift`. CI requires the strict check.

</details>

## Deployment

[CI](.github/workflows/ci.yml) tests pull requests and builds both images. After CI passes on `main`, [Deploy](.github/workflows/deploy.yml) publishes the images, migrates the database, restarts the containers and checks database connectivity.

<details>
<summary><strong>Server setup and email delivery</strong></summary>

On the VPS, keep [docker-compose.prod.yml](docker-compose.prod.yml) and a private `.env.prod` based on [.env.prod.example](.env.prod.example) in `~/portfolio-analytics/`. Set `SITE_DOMAIN`, `DATABASE_URL` and `JWT_SECRET`. The first `CORS_ORIGINS` entry sets the passkey origin and email links. Production Compose derives it from the HTTPS domain.

Use PostgreSQL 15+ with pgvector and a role without superuser or `BYPASSRLS` privileges. Deploy matching versions of the API and jobs. For manual releases, set `IMAGE_TAG` to the full commit SHA. Review [Alembic migrations](backend/alembic/versions) before rolling back. Some revisions block downgrades to preserve data and account isolation.

Registration and password recovery require `SMTP_*` settings and a verified sender. Disable link tracking and use a test inbox locally. Verification and reset links expire after 30 minutes and work once. Keep shared accounts in `PASSWORD_LOCKED_EMAILS` on both the VPS and the [price refresh job](.github/workflows/refresh-prices.yml).

The backend sends queued emails. Control each sender with `PRICE_ALERT_EMAILS_ENABLED`, `HEALTH_ALERT_EMAILS_ENABLED` and `PORTFOLIO_REPORTS_ENABLED`. Failures retry after five minutes and again twenty minutes later. Pending deliveries expire after 24 hours. Check the provider for bounces after SMTP accepts a message.

</details>

<details>
<summary><strong>Verify a release and investigate errors</strong></summary>

1. Match the CI and Deploy commit IDs. Check that **Deploy to server** ran, [API health](https://portview.dev/api/health) reports `ok` and [database health](https://portview.dev/api/health/db) reports `connected`. Review **Refresh prices** for failed, stale or missing prices.
2. From the deployed commit, run `npm --prefix frontend run review:public` with Playwright Chromium installed. Append `-- --browser=all` for Firefox and WebKit. This checks both share images, nine public pages at nine widths and the demo walkthrough. It simulates a signed-out session and blocks API calls.
3. On the authorised VPS, run the checks for a release with all mail features enabled.

```sh
cd ~/portfolio-analytics
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T backend \
  python -m scripts.verify_release --database --check-smtp --require-mail
```

With no flags, the [checker](backend/scripts/verify_release.py) reads configuration offline. Exit codes are `0` for pass, `1` for a failed check and `2` for incomplete verification.

- `--database` checks the Alembic revision, database role, row security, demo locks and prices in a read-only transaction.
- `--check-smtp` connects over TLS, signs in and sends a `NOOP` command. No email is sent.
- `--require-mail` requires SMTP settings and all three senders. Omit it if any worker is intentionally disabled. An enabled worker always requires valid mail settings.

Confirm delivery on isolated staging with two controlled inboxes. Register both users in separate browsers, record different balances and reset one password. Only that user should receive the reset and confirmation emails and lose their session. Check sign-out and one delivery to the intended recipient for each enabled alert and report.

Verify proxy limits, monitoring, [privacy contact details](https://portview.dev/privacy#contact) and [policy text](frontend/src/features/legal/documents.ts). Keep release notes free of personal data and secrets.

To trace an error on the VPS, paste the reference shown in PortView or the `X-Request-ID` header when prompted.

```sh
read -r reference
docker compose -f docker-compose.prod.yml --env-file .env.prod logs --since 24h --no-log-prefix backend | grep -F -- "$reference"
```

Set `SENTRY_DSN` independently for the server and price job. Review security alerts separately from [Dependabot updates](.github/dependabot.yml). Revisit the tokenizers and TypeScript exceptions when their parent packages change. Track the [Pillow advisory](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) and review [meteorjson maintenance](https://pypi.org/project/meteorjson/3.13.0/) before 31 May 2027.

</details>

[Privacy](https://portview.dev/privacy) · [Terms](https://portview.dev/terms) · [Financial disclaimer](https://portview.dev/disclaimer) · [MIT licence](LICENSE)
