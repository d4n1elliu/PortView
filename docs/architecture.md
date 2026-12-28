# Architecture

[PortView](../README.md) · [Development](development.md) · [Testing](testing.md) · [Deployment](deployment.md)

## Tech stack

| Layer    | Technology |
| -------- | ---------- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, ECharts, Vitest |
| Backend  | Python, FastAPI, SQLAlchemy, Alembic, pytest |
| AI       | LangChain, LangGraph, pgvector, FastEmbed, Claude |
| Database | PostgreSQL on Neon |
| Hosting  | Docker, Caddy, GitHub Actions |

## System design

In production, Caddy serves the React app and forwards API requests to FastAPI. The backend reads and writes portfolio data in PostgreSQL. A scheduled GitHub Actions workflow retrieves daily closing prices from Yahoo Finance and writes them to the database.

```mermaid
flowchart LR
    user["Browser<br/>React app"]

    subgraph vps["VPS (Docker)"]
        caddy["Caddy<br/>HTTPS and static files"]
        api["FastAPI backend"]
        local["Local AI models<br/>embeddings and reranker"]
    end

    db[("PostgreSQL on Neon<br/>with pgvector")]
    claude["Claude API<br/>chat model"]
    yahoo["Yahoo Finance"]
    actions["GitHub Actions"]

    user -->|HTTPS| caddy
    caddy -->|"/api/*"| api
    api --> db
    api --> local
    api -->|"only when AI is on"| claude
    actions -->|"deploy on merge"| vps
    actions -->|"daily price job"| yahoo
    actions -->|"save prices"| db
```

**The code is layered.** A route calls a service, and a service uses the models. Routes hold no business rules and services hold no HTTP code.

## Project structure

```
portview/
├── backend/
│   ├── app/
│   │   ├── ai/           The assistant, its tools, research search and evals
│   │   ├── domain/       Pricing rules, permissions, trade types and import errors
│   │   ├── models/       SQLAlchemy tables registered with Alembic
│   │   ├── modules/
│   │   │   ├── cash/     Transfers, CSV imports and exports, balances and cash history
│   │   │   ├── dashboard/  Personal chart layouts and saved view pins
│   │   │   ├── health_alerts/  Personal limits, alert history and email delivery
│   │   │   ├── income/   Payments, CSV imports and exports, and income analytics
│   │   │   ├── notifications/  Per-account inbox, bell preferences and read status
│   │   │   ├── passkeys/ WebAuthn verification and recovery codes
│   │   │   ├── saved_views/  Account-specific Holdings and Trades settings
│   │   │   ├── security_activity/  Private account history and browser recognition
│   │   │   └── watchlist/  Watchlists, price alerts and email delivery
│   │   ├── routes/       Other endpoints, request dependencies and error handlers
│   │   ├── schemas/      Shared types and payloads for routes/
│   │   ├── services/     Portfolio calculations and other business logic
│   │   └── main.py       FastAPI startup, middleware and router registration
│   ├── alembic/          Database migrations
│   ├── jobs/             Price jobs that run outside the API
│   ├── sample_data/      Example trades, prices, research notes and eval questions
│   ├── scripts/          Seed scripts and the eval script
│   └── tests/
│       ├── unit/         Domain rules, services, schemas and scripts
│       ├── api/          FastAPI routes, middleware, startup and OpenAPI
│       └── integration/  PostgreSQL queries, pgvector and Alembic migrations
├── frontend/
│   ├── e2e/              Playwright browser tests and Docker fixtures
│   └── src/
│       ├── api/          Shared HTTP client, API calls and generated TypeScript types
│       ├── components/   App-specific components such as TickerLink and ReviewDialog
│       │   └── ui/       Reusable controls, cards, tables and charts
│       ├── features/
│       │   ├── account/  Active sessions and account security
│       │   ├── allocation/  Portfolio weights, targets, simulated trades and price scenarios
│       │   ├── cash/     Cash activity, transfers and dashboard balances
│       │   ├── dashboard/  Chart order, layout editor and pinned shortcuts
│       │   ├── dataQuality/  Cash, trade and closing price checks
│       │   ├── health/   Live checks, alert history and personal settings
│       │   ├── imports/  Cash and income CSV previews, exports, history and rollback
│       │   ├── income/   Payment form, history and analytics
│       │   ├── notifications/  Header bell, inbox and notification preferences
│       │   ├── onboarding/  Welcome prompt and portfolio setup checks
│       │   ├── reports/  Report navigation and the statement balance summary
│       │   ├── savedViews/  Personal filters, sorting and bookmarks
│       │   ├── search/   Global search, quick links and ticker actions
│       │   ├── securities/  Security details, price history and trade markers
│       │   ├── trades/   Ledger filters, activity by currency, table and cards
│       │   └── watchlist/  Watchlist, alert history and email preferences
│       ├── hooks/        Shared hooks
│       ├── layouts/      PageLayout, AuthLayout and header navigation
│       ├── lib/          Helpers such as formatting
│       └── pages/        Route entries and page-level tests
├── docs/                 User and developer guides
├── contracts/            OpenAPI schema and TypeScript generator
├── scripts/              Local development servers and API type generation
├── Makefile              Development, test and build commands
└── .github/workflows/    CI, deploy and the daily price refresh
```

### Backend

Keep shared rules and value types in `app/domain/` independent of the database and HTTP layer. Schemas can use these types directly. Use `TYPE_CHECKING` for service types used only in method annotations.

Cash, Dashboard, Health alerts, Income, Notifications, Passkeys, Saved views, Security activity and Watchlist live under `app/modules/`. Each module defines HTTP routes in `router.py`, payloads in `schemas.py`, business rules in `service.py` and database queries in `repository.py`. Cash and Income record changes with their audit entries. Health alerts and Watchlist group alert evaluation and email delivery with their preferences.

Reuse the module queries for other features. For example, cash history, holdings and total returns use `income/repository.py` to exclude voided payments and apply date filters.

Register routers in `app/main.py` and keep SQLAlchemy models registered in `app/models/__init__.py` so Alembic can discover every table without loading the API.

### Frontend

Route entries in `pages/` choose a layout from `layouts/`. For example, `pages/IncomePage.tsx` renders `features/income/IncomeScreen.tsx` inside `PageLayout`. Sign-in, account creation and password recovery share `AuthLayout`.

Group each new screen with its feature-specific components and requests in `features/<name>/`. The `api.ts` files in Account, Cash, Health, Income and Watchlist use the shared HTTP client in `api/client.ts` and derive types from `api/generated/schema.ts`.

Use `components/ui/` for components that work independently of portfolio data and account permissions. For example, `DataTable` handles sorting and rendering, while `components/TradeTable.tsx` defines the trade columns.
