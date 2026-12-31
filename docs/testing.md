# Testing

[PortView](../README.md) · [Architecture](architecture.md) · [Development](development.md) · [Deployment](deployment.md)

Run `make test-fast` for backend and frontend tests without PostgreSQL, `make lint` for code checks and `make test-e2e` for browser coverage. See [local setup](development.md#local-setup) for prerequisites.

## Tests and linting

From `backend/`, activate the virtual environment with `requirements-dev.txt` installed. Run `pytest` for all suites or choose a command below. All suites use fake AI models.

| Command | What it checks |
| --- | --- |
| `pytest tests/unit` | Business rules, calculations, schemas and scripts |
| `pytest tests/api` | HTTP behaviour and the API contract using in-memory fakes |
| `pytest --ignore=tests/integration` | Both suites that run without PostgreSQL |
| `pytest tests/integration` | Real queries, database constraints and migrations |
| `ruff check .` and `ruff format --check .` | Lint and formatting |

**Use a disposable database for integration tests.** Migration tests drop and recreate tables. The [local setup](development.md#local-setup) provides `portfolio_test`. Set `TEST_DATABASE_URL` in `backend/.env` or your shell to a database whose name ends in `_test`. The shell takes precedence, including an empty value. Pytest ignores the application's `DATABASE_URL`.

Without a test URL, local runs skip the integration suite. CI runs the unit and API tests first. Its integration step requires a test URL and uses a temporary database.

From `frontend/`, run the frontend checks with npm.

```bash
npm test
npm run lint
npm run format:check
npm run typecheck
```

## Browser tests

Start Docker and run these commands from the project root. Repeat the install steps when the Playwright version changes.

```bash
npm ci --prefix frontend
(cd frontend && npx playwright install --only-shell chromium)
make test-e2e
```

Playwright starts the production web and API images with a separate PostgreSQL database using `docker-compose.e2e.yml`. Keep `127.0.0.1:4173` free. The test API runs migrations, seeds a small portfolio and captures registration and password reset emails inside its container. It uses temporary credentials and needs no local environment files, running development servers or SMTP account. The stack is removed after the run.

Run `npm --prefix frontend run test:e2e -- visitors.spec.ts legal.spec.ts` to check the homepage and demo without API access, keyboard navigation in the preview chart, email verification, first sign-in and the return from policy pages with and without a session.

Run `npm --prefix frontend run test:e2e -- production.spec.ts --grep "public link previews"` to check the Open Graph tags and PNGs for `/` and `/demo` with JavaScript disabled.

To refresh the homepage image, capture the signed-out page in Chromium at 1600 × 836 with a device scale factor of 0.75. This produces a 1200 × 627 PNG. Check that a centred 3:2 crop still includes the logo, headline and chart. Save the image in `frontend/public/` under a fresh filename, then update `og:image` in `frontend/index.html` and the expected filename in `frontend/e2e/production.spec.ts`.

The suite covers sign-in and recovery, permissions, trade, cash and income imports, duplicate detection, rollback, charts, failed page downloads and mobile navigation. Run `npm --prefix frontend run test:e2e -- cash-import.spec.ts income-import.spec.ts` to check both statement imports and simultaneous confirmations. When a failed test has a trace, open it from `frontend/` with `npx playwright show-trace <path-to-trace.zip>`.

Run `npm --prefix frontend run test:e2e -- ledger-exports.spec.ts` to check export permissions, the historical cash cutoff and both downloads against their templates and import previews.

Run `npm --prefix frontend run test:e2e -- research.spec.ts` to check library search, passage links through sign-in, uploads, duplicate handling, mobile filters, security links and accessibility during refresh.

Run `npm --prefix frontend run test:e2e -- auth-layout.spec.ts account-sections.spec.ts reporting.spec.ts` to check login and account focus, report navigation, CSV and print output, filtered broker downloads and export permissions.

Run `npm --prefix frontend run test:e2e -- navigation.spec.ts production.spec.ts` to check keyboard focus during navigation, layout stability on slow connections, chart downloads and cache headers. On a phone, the dashboard summary can load before the chart renderer. Scroll towards a chart or focus its data control to load the graphic. The data table works even if the chart download fails.

Run `npm --prefix frontend run test:e2e -- passkeys.spec.ts` to test enrolment, sign-in, device changes and single-use recovery with Chromium's virtual authenticator on `localhost`. These tests disable traces and screenshots to keep recovery codes out of recordings.

Run `npm --prefix frontend run test:e2e -- security-activity.spec.ts` to check browser recognition, failed sign-ins, history filters, pagination and session revocation on a narrow screen.

Run `npm --prefix frontend run test:e2e -- health-alerts.spec.ts` to check saved preferences across sessions, issue and status filters, email opt-out and mobile accessibility.

Run `npm --prefix frontend run test:e2e -- notifications.spec.ts notification-preferences.spec.ts` to check keyboard access, mobile layout, category and date filters, ticker search, bell preferences across sessions, email settings, Watchlist synchronisation and health alert status after bulk updates.

Run `npm --prefix frontend run test:e2e -- global-search.spec.ts` to check keyboard and touch navigation, role permissions, prefilled forms, slow catalogue responses and recovery from failed downloads.

Run `npm --prefix frontend run test:e2e -- saved-views.spec.ts` to check bookmarks across sessions, account isolation, mobile filters, stale edits and recovery from failed requests.

Run `npm --prefix frontend run test:e2e -- dashboard-layout.spec.ts` to check chart order, pinning, cross-session conflicts, keyboard navigation, mobile retries and shared demo defaults. It also checks the chart and health panel layout, the **Jump to** menu and large signed amounts at up to 200% text size.

Run `npm --prefix frontend run test:e2e -- watchlist.spec.ts` to check target editing, daily changes, sorting, responsive layouts, keyboard focus and the email settings link.

Run `npm --prefix frontend run test:e2e -- allocation.spec.ts allocation-prices.spec.ts` to check mobile and desktop allocation views, whole-unit projections, price scenarios, stale price warnings and preview permissions.

Run `npm --prefix frontend run test:e2e -- trades.spec.ts ledger.spec.ts` to check the mobile ledger, filtered CSV exports, audit links, dialog focus, duplicate detection and rollback.

Run `npm --prefix frontend run test:e2e -- income.spec.ts` to check payment entry, sorting, filtered exports, voids, keyboard navigation and the mobile path from a holding in Analytics to its payments.

Run `npm --prefix frontend run test:e2e -- cash.spec.ts` to check transfer corrections, filtered downloads, mobile sorting and the path from a daily close to its read-only activity.

Run `npm --prefix frontend run test:e2e -- first-portfolio.spec.ts onboarding.spec.ts` to check the guide, permissions, dismissal and keyboard navigation. The phone walkthrough starts its own empty portfolio with a current test price and records a deposit, buy and sale through the forms.

Run `npm --prefix frontend run test:e2e -- data-quality` to check price review, search, error recovery and permissions. The mobile correction test uses a separate disposable portfolio with an unfunded purchase and an oversold trade on the second page of executions.

Run `npm --prefix frontend run test:e2e -- accessibility.spec.ts` to check narrow layouts, keyboard scrolling, touch controls and chart data when the renderer is unavailable. Playwright runs axe on sign-in, the cash dialog, expanded valuations, holdings, the security catalogue and trade navigation. For a manual check with a screen reader, use Tab to reach the skip link, press Enter to skip navigation, open a dialog and press Escape to return to its trigger.

CI runs the same suite on pull requests and pushes to `main`. Download the `playwright-failures` artifact for traces and screenshots within seven days of a failure.

## Public release review

After deployment, run this optional check from the repository root with the frontend dependencies and Playwright Chromium installed. It needs internet access and runs separately from the Docker suite.

```bash
npm --prefix frontend run review:public
```

With Firefox and WebKit installed as well, append `-- --browser=all`. The review loads the homepage, demo, sign-in, registration, password recovery and policy pages at nine widths from 320 to 1920 pixels. It checks overflow with enlarged text, runs axe at phone and desktop widths, then follows the README walkthrough to compare Westgate Stores’ average cost with its last price.

The browser receives public files from `https://portview.dev` through a fixed list of allowed GET requests. The check simulates a signed-out session, blocks other API calls and does not submit forms. The normal `make test-e2e` command runs only against disposable containers. Use the [release checks](deployment.md#verify-a-release) for the running backend, account isolation and email delivery.
