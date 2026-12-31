# Deployment

[PortView](../README.md) · [Architecture](architecture.md) · [Development](development.md) · [Testing](testing.md)

Two Docker containers run on the VPS. Caddy serves the React app over HTTPS and forwards `/api/*` requests to FastAPI in the second container. Neon hosts the database.

Before sharing a deployment, review the contact instructions, provider locations, cookie lifetimes and retention details in `frontend/src/features/legal/documents.ts`. Update the date of each document you change.

## Release workflow

1. For each pull request, CI checks formatting, lint and types, runs tests and builds both Docker images.
2. After a merge passes CI on `main`, the Deploy workflow publishes `ghcr.io/d4n1elliu/portview-backend` and `ghcr.io/d4n1elliu/portview-web`. It connects to the server over SSH, pulls both images tagged with the tested commit SHA, runs the migrations and restarts the containers.
3. It finishes by checking the site's health endpoint, and fails if the site does not come up healthy.

Production Compose uses published images. The VPS needs only `docker-compose.prod.yml` and `.env.prod` in `~/portfolio-analytics/`. For manual deployments, export `IMAGE_TAG` with the full release commit SHA to select both images. To build locally from the repository root, run `docker build -t portview-backend ./backend` and `docker build -t portview-web ./frontend`.

## Verify a release

### Public site

1. Match the successful **CI** run on `main` to the **Deploy** run for the same commit. Check the **Deploy to server** job ran. A skipped job does not verify a release.
2. Check [API health](https://portview.dev/api/health) and [database connectivity](https://portview.dev/api/health/db). Expect HTTP 200 with `status` set to `ok` and the second response to include `database` set to `connected`.
3. From the repository root, run `npm --prefix frontend run review:public` for the [signed-out browser review](testing.md#public-release-review). It checks the deployed frontend independently of the API.
4. Check the latest **Refresh prices** summary for failed, stale or missing prices. The public demo always uses fixed sample prices. Verify that the [privacy contact instructions](https://portview.dev/privacy#contact) give visitors a working private way to reach the operator.

### Running backend

Run the following from the deployment directory against an authorised, running backend. The command checks the container's injected settings, ignores local dotenv files and prints no configuration values. It does not start workers, send mail, contact a monitoring service or access the database by default.

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T backend python -m scripts.verify_release
```

- Confirm the site and passkey origin, cookie flags, session lifetime and signing key checks pass. The signing key check covers length and the example placeholder. Keep the generated key private.
- Append `--require-mail` when verifying registration, recovery, alerts and reports. Otherwise an intentionally disabled sender appears as `OFF`. Incomplete SMTP settings fail. A configured sender still needs an inbox test.
- Append `--database` only when authorised to query that database. The command opens a read-only transaction using the backend role. It checks role privileges, forced row security and policy presence on portfolio tables, password locks for active demo users, and dated price coverage for the active catalogue. No active securities, stale prices or missing prices fail the coverage check. Review `PASSWORD_LOCKED_EMAILS` for additional shared accounts.
- Exit codes are `0` for the requested checks passing, `1` for failed checks and `2` for incomplete verification. Review skipped checks separately. Confirm the scheduled **Refresh prices** job uses the same release and lock list. Check where errors go and whether AI tracing is intentionally enabled.

### Account and delivery checks on staging

Use an isolated staging database with fictional data, two controlled inboxes and separate browser profiles. These steps create records and send mail. Keep automated [integration and browser tests](testing.md) on their own disposable databases.

| Check | Expected result |
| --- | --- |
| Register two personal accounts | Each address receives one verification message. Each HTTPS link uses the staging host, works once and opens a separate empty portfolio. |
| Check access and sign out | Record a fictional transfer in one account. Only that account sees it in Cash, Dashboard and statements. Sign out, reload a protected page and confirm access ends. The other account stays signed in. |
| Reset a password | Use a fresh reset link once. A second use fails. Earlier sessions end and one password-change confirmation arrives. |
| Exercise each enabled sender | Opt one account into a test price alert, health alert and scheduled report. Compare one qualifying event or period per sender with delivery history and the inbox. Confirm one delivery each, no duplicate after the next poll, and no message for the other account. |
| Check request controls | Review the login-limit and cross-origin tests in CI. Confirm the staging proxy supplies distinct client addresses and the API port stays private. Limits apply per backend process. |
| Trace a safe failure | Use a controlled failure in the staging test harness. Match its request ID to the redacted event. Check that credentials, addresses, request bodies and tokens are absent. Confirm delivery in the monitoring project if enabled. |

Record the commit, UTC check time, environment, individual results, price dates and delivery counts in the private release notes. Mark outstanding checks as unverified. Never attach raw logs, credentials, email links, cookie values or personal account details.

## Configuration and price refresh

The server's settings are listed in `.env.prod.example`. Closing prices are refreshed by a scheduled workflow on weekdays.

The refresh saves each security independently. If a fetch or save fails, or a security still has stale or missing prices, the workflow reports a failure and opens or updates an issue. Check the run log for affected tickers. A day without new quotes is fine when the stored close is still current.

## Enable account creation and password recovery

1. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` and `SMTP_FROM` in `~/portfolio-analytics/.env.prod` on the server. Use a sender verified by your mail provider. Port 587 uses STARTTLS and port 465 uses implicit TLS. Keep credentials out of Git and disable link tracking for verification and reset emails.
2. Check `SITE_DOMAIN` before deploying. Docker Compose supplies the HTTPS site address as the first `CORS_ORIGINS` entry, which PortView uses for verification and reset links. For local development, use `backend/.env`, a test SMTP inbox and the local frontend address, normally `http://localhost:5173`.
3. The deploy workflow applies the migration and starts the backend with the new settings. If you change mail settings later, the next deployment will pick them up. To apply them immediately, export `IMAGE_TAG` with the full commit SHA of the deployed release and run `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --no-build --pull never --force-recreate backend` in the server deployment directory. Without mail settings, sign-in and the public demo remain available. Registration and password recovery report that email is unavailable.
4. Test **Create account** with an unused address you control. Verify the email, choose a name and password, and sign in. Check that you see an empty portfolio. Existing, seeded and password-locked addresses cannot be registered again.
5. Test **Forgot password?** with an active account whose inbox you control. Accounts listed in `PASSWORD_LOCKED_EMAILS` and inactive accounts cannot reset their passwords. The example demo addresses have no inbox.

The latest verification or reset link works once for 30 minutes. Wait at least two minutes before requesting another. Changing the password also cancels outstanding links. A successful reset ends all sessions for that user and triggers a confirmation email.

PortView limits requests per address and IP in each backend process. It sends email in the background, so an accepted request does not guarantee delivery. If a message fails, check the backend logs for `email_delivery_failed` and your provider's delivery records.

## Delivering portfolio reports

Deployment applies the migrations for `report_subscriptions` and `report_deliveries`. The latter stores the account ID, period, frequency, status, attempt count and timestamps. Email bodies, recipient addresses and portfolio values stay out of the delivery log.

The backend uses the same SMTP settings as watchlist emails and password recovery. Production Compose enables the worker when SMTP is configured. Set `PORTFOLIO_REPORTS_ENABLED=false` in the server's `.env.prod` to pause it, or set it to `true` in `backend/.env` for local testing with a test database and inbox. No additional scheduled job is needed.

PostgreSQL stores the next delivery for each subscription. The backend checks on startup and at least hourly, waking for scheduled sends and retries. Inactive accounts and addresses in `PASSWORD_LOCKED_EMAILS` cannot receive reports. Failed sends retry after five minutes and then twenty minutes. The sender skips deliveries that are at least 24 hours late. It reuses a [Resend idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) per account, frequency and period. **Last sent** means the SMTP server accepted the message.

## Delivering portfolio health emails

Production Compose enables the health alert sender when SMTP is configured. Each user must opt in. Set `HEALTH_ALERT_EMAILS_ENABLED=false` in the server’s `.env.prod` to pause this sender. Local delivery is off unless you set it to `true` in `backend/.env` and configure a test inbox.

The existing price workflow queues notifications in PostgreSQL. Keep SMTP credentials on the VPS. Built-in demo accounts are skipped automatically. If you lock other shared addresses on the server, mirror the comma-separated `PASSWORD_LOCKED_EMAILS` value in the GitHub Actions secret of the same name to exclude them from scheduled history. The API independently checks eligibility before showing history or sending mail.

The sender uses the watchlist polling schedule and rechecks preferences, account eligibility and current issues before sending. It retries failures after five minutes and then twenty minutes, using one delivery key per summary. Pending messages expire after 24 hours. **Email sent** means the SMTP server accepted the message. If a check fails, look for `health_alerts_failed` in the price job logs. Prices already saved remain available.

## Delivering watchlist emails

The price job queues emails in PostgreSQL alongside new alerts. The API on the VPS uses the same SMTP settings as password recovery. Keep SMTP credentials on the server. Production Compose enables the sender when mail is configured. Set `PRICE_ALERT_EMAILS_ENABLED=false` to pause delivery, or set it to `true` in `backend/.env` for local testing with a test database and inbox. Inactive accounts and addresses in `PASSWORD_LOCKED_EMAILS` cannot receive alerts.

The backend checks the queue every five minutes on weekdays from 08:00 to 10:00 UTC around the scheduled refresh, and hourly otherwise. If delivery fails, the sender retries after five minutes and once more twenty minutes later. Pending emails expire after 24 hours. In `price_alert_emails`, `sent` means SMTP accepted the message. Check the mail provider for subsequent bounces. Retries use the same [Resend idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) per alert.

## Investigating errors

The API returns a new `X-Request-ID` on each application response. To find a failed request, copy the reference shown by PortView or the header in the browser's Network tab. On the VPS, run the following from `~/portfolio-analytics` and paste the reference when prompted.

```sh
read -r reference
docker compose -f docker-compose.prod.yml --env-file .env.prod logs --since 24h --no-log-prefix backend | grep -F -- "$reference"
```

PortView writes one JSON event per line. `request_failed` includes the route template, status, duration in milliseconds and request ID. Unexpected exceptions add the error type and, when available, the code location. A stream can fail after its HTTP status was sent. Successful `/health` probes stay quiet.

- For scheduled mail, check `mail_queue_failed` and `mail_delivery`. A `retrying` outcome is temporary. Check the attempt count and the final outcome before intervening.
- For market data, check the **Refresh prices** workflow. `price_issue` identifies the affected catalogue ticker and `price_refresh_completed` summarises the run. `price_refresh_failed` means the job could not finish.
- Request bodies, raw URLs, headers, email addresses, portfolio amounts and exception messages are excluded from these events. LangSmith tracing has its own settings.

**Optional Sentry reporting.** Leave `SENTRY_DSN` unset to use local logs only. To forward backend errors, set it in `~/portfolio-analytics/.env.prod` and redeploy. To enable reporting for the separate price job, add `SENTRY_DSN` as a GitHub Actions repository secret. Either can be enabled independently. Configure notifications in the Sentry project.

Only error events are forwarded, with the event name, environment, request reference, route template, method, status, job, outcome, error type and code location when present. No browser SDK, session replay, stack traces or tickers are sent. If setup fails, look for `error_reporting_unavailable` in the local logs.

## Database migrations

Deployment runs `alembic upgrade head` before starting the new containers. Migration `62ae7cc9135b` adds `stock_splits` and a nullable `prices.adjusted_through`. Existing quotes and trades are preserved. Active splits block downgrading this revision. A schema downgrade past the ledger revision stops if it would reactivate rolled-back trades.

Revision `c97e134df8a7` requires PostgreSQL 15 or newer. It adds pending registrations, portfolio ownership, scoped uniqueness and row security on seven ledger tables. Existing portfolio records retain a null owner and remain shared by team roles. Deploy the API and all price, alert and reporting jobs from the same release. Use a database role without superuser or `BYPASSRLS` privileges. Once personal accounts exist, keep all services on a version that understands portfolio ownership. The migration blocks downgrades while personal accounts, personal records or live registration links remain.

Revision `8bd514a7c612` creates a separate `benchmark_prices` table. The next successful price refresh with adjusted quotes populates it. Each refresh replaces the adjusted series together because distributions can revise earlier values. The standard price history CSV supplies ordinary closes only. Until adjusted history is available, portfolio total return works without a benchmark line.

Revision `af38173b0c25` adds `allocation_plans`. Existing ledgers stay unchanged and no new settings are needed. Downgrade is blocked while saved targets exist.

Revision `09ac2ee391fb` creates `cash_transfers` without changing earlier records or generating deposits. No environment settings are required. Downgrade is blocked while any transfers exist, including voided entries.

Revision `74a021f816de` adds a nullable `trades.voided_at` timestamp. Existing trades keep their current status. Once any trade has been voided, keep the backend on a version that honours this field. The migration blocks downgrades that would reactivate those trades.

Revision `4626e1b04635` adds `revision` and `archived_at` to `securities`. Existing securities start active at revision 1. Restore archived tickers before downgrading. No new environment settings are required.

Revision `dec89461aee2` adds a unique `reference` and a `client_label` to `user_sessions`. Existing sessions keep their sign-in and expiry times and appear as **Unknown browser**. Only new sign-ins receive browser labels. No new environment settings are required.

Revision `d699a71ee63d` adds a random WebAuthn user handle to each account and tables for passkeys, five-minute challenges and recovery code hashes. Existing passwords and sessions remain valid. Once anyone enrols, keep the backend on a version that enforces two-factor authentication. Older versions accept a password alone. The migration blocks a schema downgrade while passkeys exist.

Passkeys use the first `CORS_ORIGINS` entry as the exact browser origin and its hostname as the relying party ID. Production Compose already sets this to the HTTPS site from `SITE_DOMAIN`. Keep the hostname stable. For local testing, open `http://localhost:5173`. No new environment variables are required.

Revision `ba97151b80b3` adds an empty `security_events` table. History starts at deployment. Existing accounts, sessions and passkeys stay valid. The API excludes events once they reach 90 days and deletes expired rows at startup and daily, including for inactive accounts. Check the logs for `security_activity_cleanup_failed` if cleanup fails. A populated table blocks schema downgrade. Browser alerts use the existing SMTP settings.

Revision `08cdc19e5eb8` adds `health_alert_preferences` and `portfolio_alerts`. The first price refresh after deployment starts each personal account’s history. A downgrade stops if custom preferences or alerts would be lost.

Revision `6ee75a31099c` adds read status to health alerts, report deliveries and security events. Existing events start as read. Existing watchlist alerts keep their read status and show their price date. New watchlist alerts also record when they were created. A schema downgrade discards the new read flags and creation timestamps but keeps the original events and watchlist read status. No additional settings or scheduled jobs are required.

Revision `66e4386402b4` adds an empty `notification_mutes` table. All categories remain enabled by default. The API checks expiry when reading preferences, so no new job or environment variable is needed. The migration blocks a downgrade while any indefinite mute or unexpired pause remains.

Revision `618f9ac5adf8` adds an empty `saved_views` table. It needs no new settings or scheduled jobs. The migration blocks a downgrade while any saved views exist.

Revision `f500275e8eec` adds `dashboard_layouts` and `dashboard_pins`. Accounts use the default layout until they save changes. No additional settings or jobs are required. A downgrade is blocked until all accounts have restored the default charts and removed their pins.

Revision `f69bf681ae25` adds `welcome_dismissed` to `users` and `user_sessions`. Existing accounts and sessions see the welcome prompt until dismissed. A downgrade removes these flags, so the prompt will reappear if you upgrade again.

Revision `f4f2a549e1d2` adds income batches and optional source rows to `income_payments`. Existing payments keep their values and have no import reference. No new settings are required. To preserve the audit trail, the migration blocks a downgrade once an income file has been imported, even after rollback.
