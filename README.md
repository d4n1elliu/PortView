# PortView

Track holdings, analyse performance and explore research with AI.

PortView is a full-stack portfolio analytics application modelled on the internal tools used by investment teams. It combines trade tracking, historical valuations, benchmark comparisons and an AI assistant that answers questions using portfolio data and research notes.

> **Personal project.** Built around a fictional fund. It contains no real client data and is not affiliated with any investment firm.

Choose **Explore demo** (`/demo`) to try a read-only portfolio with fictional holdings, charts and filters. It runs in the browser without sending requests to the API. **Create account** (`/create-account`) sends a verification link. Open the link, set a display name and password, then sign in to an empty personal portfolio. Use sample financial data only.

The footer links to the public Privacy Policy (`/privacy`), Terms of Use (`/terms`) and Financial Disclaimer (`/disclaimer`). These pages work without an API session. CSV import previews send files to the server, while broker reconciliation runs in the browser.

Before sharing a deployment, review the contact instructions, provider locations, cookie lifetimes and retention details in `frontend/src/features/legal/documents.ts`. Update the date of each document you change.

## Features

- **Guided onboarding.** Open the setup guide from Dashboard, Account or search to check opening deposits, trades and market prices.
- **Data quality.** Trace a cash shortfall to the first negative close, find the sale that exceeded holdings and check missing or stale prices.
- **Global search.** Find securities, pages and saved views from the header. Press `⌘ K` on Mac or `Ctrl K` on Windows and Linux.
- **Saved views.** Save personal filters, dates and sort order for Holdings and Trades, then reopen them on any device.
- **Personal dashboard.** Choose which charts to see, change their order and pin up to four saved views for quick access on any device.
- **Security catalogue.** Search securities, check price coverage and review archived tickers. Operations can add ASX securities, edit their details and archive or restore unused entries.
- **Trades.** Review buys, sells and fees by currency in a table or on cards. Operations can record trades, preview CSV imports, check duplicates, correct or void individual trades and roll back imports.
- **Cash.** Track each currency separately, follow daily closes and inspect the activity behind a balance. Record deposits and withdrawals, import or export transfers and review past imports.
- **Money-weighted returns.** See how the timing and size of transfers affect your return and compare it with the time-weighted return including cash.
- **Income.** Record dividends and distributions, review payments by currency and export filtered results. Compare monthly receipts with the previous year and trace each holding’s income back to its payments.
- **Corporate actions.** Preview, record and reverse stock splits and consolidations on Trades or a security’s page. Each change appears in audit history.
- **Allocation.** Compare current, target and projected weights by currency. Filter positions by drift, concentration or price issues and review simulated trades and cash.
- **Price scenarios.** Compare how the same market, sector and holding price changes would affect the current portfolio and a rebalance preview.
- **Holdings.** Compare market values, daily price changes and position weights in a configurable table or cards. Select a ticker to see its price history and trades.
- **Watchlist.** Compare daily price changes and see which securities are closest to your targets, including securities you don’t hold.
- **Price alerts.** Get optional emails for new watchlist target crossings, review alert history and mark alerts as read.
- **Portfolio reports.** Preview and print completed weeks or months, schedule email summaries and review delivery history.
- **Market data.** The Dashboard and Holdings show how many open positions have prices. Select an affected ticker to review its price history. Holdings coverage follows your filters and the selected date.
- **Portfolio health.** Set a personal drawdown limit, filter live checks by severity, review active and resolved alerts, and choose which new issues to receive by email.
- **Notification centre.** Review health alerts, watchlist targets, report deliveries and account activity in one inbox. Pause or mute categories in the bell without losing their history.
- **Dashboard.** Market value, realised and unrealised profit, sector allocation, the portfolio's value over time, and a choice of price or total return against a benchmark. After the last sale, you can still see realised profit, review historical returns and open the list of closed positions.
- **Portfolio statements.** Reconcile opening and closing values for one currency, review the cash movements and gain or loss for each position, then print or save a PDF.
- **Broker reconciliation.** Compare closing quantities and cash, search by ticker or company, filter by mismatch type and export the differences.
- **Return contributions.** See how each holding and sector affected the portfolio return, including sales, fees and recorded income.
- **Risk and drawdown.** Compare volatility and declines with the benchmark. Check when the largest decline started, where it bottomed out and whether the portfolio recovered.
- **Login and roles.** Each role has its own permissions. Email delivery enables both account creation and password recovery.
- **Two-factor authentication.** Add a passkey in Account and save single-use recovery codes for when your device is unavailable.
- **Active sessions.** Check which browsers are signed in and end other sessions from Account.
- **Security activity.** Review the last 90 days of sign-ins and account changes. With SMTP configured, PortView emails you when you sign in from an unfamiliar browser.
- **AI assistant.** Ask questions about the portfolio in plain English. Answers stream in, show which tools were used, and conversations are saved.
- **[Research library](#research-library).** Search PDF, Markdown and text files, filter by security or date and share a link to a specific passage.

## Tech stack

| Layer    | Technology |
| -------- | ---------- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, ECharts, Vitest |
| Backend  | Python, FastAPI, SQLAlchemy, Alembic, pytest |
| AI       | LangChain, LangGraph, pgvector, FastEmbed, Claude |
| Database | PostgreSQL on Neon |
| Hosting  | Docker, Caddy, GitHub Actions |

## System design

The browser only ever talks to Caddy. Caddy serves the React app and passes API calls to the backend, which is the only part that touches the database or the AI model.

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

## Key decisions

**Positions come from the ledger.** PortView replays trades and active splits using weighted average cost and decimal arithmetic. It keeps the original trade quantities, prices and fees intact.

**Trade ledger.** Open **Trades → Ledger** and filter by ticker, side or an inclusive date range. The summary covers all matching active trades, including other pages. It shows the first and last trade dates, the number of securities and the split between buys and sells. Trade value is quantity multiplied by execution price, rounded to cents for each trade. Purchases, sales and fees appear separately for each currency.

Choose **Table** to sort by a column heading or **Cards** to use the sort menu. On phones, expand **Trade values** for the currency breakdown and **Filters and sort** for the controls. Switching to **Import history**, **Corporate actions** or **Audit history** keeps the ledger filters and sort order.

The authenticated `GET /trades` response includes `gross` on each trade and an `activity` summary grouped by currency. Use `sort=gross` to order the ledger or CSV export by trade value before fees. Sorting compares the recorded amounts without currency conversion. The CSV columns stay the same.

**Stock splits and consolidations.** In **Trades → Corporate actions**, Operations can select **Record split**, enter the effective date and the issuer’s ratio, then preview the position before and after the change. A 2-for-1 split turns 100 units at an average cost of $40 into 200 at $20. A 1-for-5 consolidation turns 100 units into 20. Total cost, realised profit and cash flow stay unchanged. Splits apply before trades on the effective date. Import trades in the units used at execution.

**Historical prices.** New Yahoo closes carry the date through which they reflect splits. For older rows without that information, check the price source before confirming. Choose **Original prices** for closes in the old units, **Already adjusted for this split** for closes in the new units, or **Adjusted from a date** for a mix where the later rows were adjusted. Enter the first adjusted closing date in that last case. PortView uses the units held on each valuation date and shows charts and benchmark prices in current units.

**Reversals.** Only one active split is allowed per ticker and date. To correct a split, reverse it with a reason and record the replacement. PortView rechecks the ledger on confirmation and reversal. It blocks changes that leave a later sale short or require rounding units beyond six decimal places.

**Manual entry.** Under **Trades → Record trade**, Operations can search the catalogue and enter a completed buy or sell. Enter the execution date, quantity, unit price and total brokerage fees. Check the trade value and signed cash change in the security’s currency before selecting **Save trade**. Confirm a match only for a separate execution. PortView rechecks the preview on save and never sends orders to a broker.

**Sales are checked in trade date order.** On the same date, saved trades come first, followed by new entries in submission or CSV row order. A sale must have enough units after splits and leave enough for later sales. A rejected sale blocks the entire CSV import or individual entry.

**Import review.** In **Trades → Import CSV**, choose a file and select **Preview trades**. The preview checks the trade date, ticker, side, quantity, unit price and fees against existing trades and earlier rows. Matches are skipped by default. Select a match only for a separate execution, then choose **Update preview**. Review the totals and confirm. PortView rechecks the selected trades and saves them together. If the ledger changed, preview again. A file already linked to an active import cannot be imported twice.

**Corrections, voids and rollbacks.** Operations can select **Correct** or **Void** on any active trade and enter a reason. Voided trades leave active calculations and exports. Their details remain in audit history and imported rows are marked **Voided** in the batch review. Select a filename in **Import history** to roll back the remaining active rows with a reason. Only a full rollback releases the file for reimport. PortView rejects changes that create or increase a shortfall in units or leave a payment without a preceding purchase.

**Cash income.** On Income, enter the net amount received for the whole position in the security's currency. The payment date may fall after a sale. To correct a receipt, void it with a reason and enter the replacement. Total P&L includes realised trading profit, unrealised profit and recorded income. Market value and cost basis exclude cash income. Historical holdings include payments through the selected date.

**Payment history.** In **Income → Payments**, filter by ticker, calendar year, income type or currency. The summary covers all matching active payments across every page. It shows the payment dates, number of securities and the split between dividends and distributions for each currency. Sort the table by date, ticker, type or net cash. In the phone layout, open **Filters and sort** above the cards. Net cash sorts by the recorded amount without currency conversion.

`GET /income` accepts `ticker`, `year`, `kind` and `currency`. Set `sort` to `paid_on` (default), `ticker`, `kind` or `amount`, with `order=asc` or `order=desc` (default). The summary fields `securities`, `first_date`, `last_date` and `totals` use the same filters as the rows.

**Income imports.** In **Income → Import CSV**, Operations can download the [income template](frontend/public/income-payments-template.csv). Add one row per payment. PortView credits cash automatically, so leave these payments out of deposit files.

```csv
ticker,paid_on,kind,amount,currency
BHP,2025-03-05,dividend,12.30,AUD
VAS,2025-04-15,distribution,36.50,AUD
```

Save the file as UTF-8. Enter the date you received each payment as `YYYY-MM-DD`. Future dates are rejected. Each ticker needs a recorded purchase on or before its payment date. Use `dividend` or `distribution` and a positive net amount with up to two decimal places. Leave `currency` blank or omit the column to use the security's currency. A different currency fails validation. The default limits are 1 MiB and 5,000 data rows.

Select **Preview payments** to review new amounts by currency. PortView skips matches against active payments and earlier rows using ticker, payment date, type and amount. **Show duplicates only** filters the preview. **Confirm import** saves all new rows together. Fix any row errors first. Changes to the file or relevant payment history require another preview.

In **Income → Import history**, select a file to inspect its saved rows. Operations can enter a reason and select **Confirm rollback** to void the remaining active payments. PortView preserves the audit trail and blocks individual voids and rollbacks that would create a new end-of-day cash shortfall. To import the same file again, roll it back first. The duplicate check also recognises renamed files.

**Income analytics.** Open **Income → Analytics** and choose a ticker, calendar year and, when available, currency. In **Compare years**, the current year runs through today in the market time zone and uses the same dates last year for comparison. Earlier years compare January through December. If the prior period has no receipts, PortView shows only the cash change.

Choose **Payment type** to see monthly dividends and distributions stacked together, or open **Monthly figures** for exact amounts. Analytics always includes both payment types. Select **Sector** to group income by the security’s current sector. In **Holding**, choose **View payments** to open the receipts for that ticker and year.

**Yield on cost.** For each holding that paid income in the selected period, PortView divides net receipts over the 12 months ending on the report date by the remaining purchase cost, including buy fees. For example, $45 received on a holding that cost $1,000 gives 4.50%. Splits preserve cost. Whole-position payments can arrive after a sale, so PortView keeps them in income but withholds the yield for closed positions, incomplete trade histories and holdings bought or sold during those 12 months. Only recorded, active payments count. Missing receipts can understate the result.

**Cash balances.** On **Cash**, Operations can select **Record transfer** to enter a deposit or withdrawal from a statement. Start with the actual opening deposit on or before the first purchase and enter subsequent transfers in date order. PortView starts from zero in each currency and never infers funding from imported trades. Choose AUD or a currency used by the portfolio. Provide distinct references for separate transfers with identical dates, amounts and directions. All signed-in users can read references, so omit sensitive details.

**Cash activity.** In **Cash → Activity**, each currency has its own total and breakdown of deposits, withdrawals, net trades and income. Filter by currency, activity type and inclusive dates. On phones, open **Filters** above the summary. Choose **Transfers only** under **Activity type** to hide trades and income. The totals and each entry’s running balance still include earlier and hidden activity. Choose **As of** for a read-only snapshot and **Show current cash** to clear both dates.

Sort the table or cards by date, type, reference, signed amount or balance after the entry. Sorting covers all pages and keeps each balance attached to its original entry. Amounts sort without currency conversion.

**Balance history.** Select **View AUD history** on the AUD summary, or open **Cash → Balance history** and choose a currency. Set a start date or select **30D**, **90D**, **YTD** or **All**. Each range ends on the selected **As of** date or today. Opening cash is the balance immediately before the start date. Cash in and cash out include all activity during the period, regardless of the activity type filter.

Open **View chart data** to see daily changes, closing amounts and entry counts in a table or a list on phones. Choose **View activity** to inspect a single day. **Back to balance history** restores the date range, currency and selected row. Changing the date range keeps the displayed currency. Use **Clear filters** to restore the default currency and dates.

The line holds the previous close between activity dates. A boundary marked **Carried forward** has no entries. A shortfall or oversale changes the label to **net movement** until the history is corrected.

`GET /cash` and `GET /cash/history` accept `currency`, `date_from` and `as_of`. The history endpoint returns one currency and defaults to AUD when it has activity, otherwise the first active currency alphabetically. With no activity it returns an empty series. The activity endpoint also supports `kind`, `transfers_only`, `sort` and `order`.

**Cash imports.** In **Cash → Import CSV**, Operations can download the [CSV template](frontend/public/cash-transfers-template.csv). Include only external deposits and withdrawals. Trades, fees and income already appear in cash activity.

```csv
effective_date,kind,currency,amount,reference
2026-01-02,deposit,AUD,1250.00,Opening deposit
2026-01-20,withdrawal,AUD,75.35,Transfer 42
```

Use UTF-8, dates through today, a currency listed in the dialog and positive amounts with up to two decimal places. The optional `reference` accepts up to 100 characters. The default limits are 1 MiB and 5,000 data rows.

Select **Preview transfers** to see each currency's starting and projected balance. PortView skips rows that match an active transfer or an earlier row on date, type, currency, amount and trimmed, case-sensitive reference. **Show duplicates only** filters the review list. **Confirm import** saves all new rows together. Fix any errors first. A change to the file or relevant cash history requires a fresh preview.

In **Cash → Import history**, select a filename to review its saved rows. Operations can enter a reason and choose **Confirm rollback** to void all remaining active transfers together. PortView checks for later shortfalls, keeps the audit history and releases the file for reimport only after rollback. Renaming the file alone does not bypass the duplicate check.

**Cash and income exports.** Operations and Portfolio Managers can open **Cash** or **Income**, select **Export CSV**, check the inclusive dates and currency, then select **Download CSV**. Changing the export filters leaves the page filters unchanged. Both downloads include active entries from every page, oldest first. Voided entries, rolled-back rows and operator names are excluded. If nothing matches, adjust the filters in the dialog.

- **Cash** downloads deposits and withdrawals with their references. The dialog starts with the selected currency and dates. Filtering for deposits or withdrawals also sets **Transfer type**. The amount is positive for both, and `kind` identifies the direction. The **As of** date caps historical exports. Trades, fees and income stay out of this file to avoid double-counting.
- **Income** downloads net dividends and distributions in each security's currency. The dialog starts with the selected ticker, year, payment type and currency. In **Analytics**, it starts with both payment types for the displayed currency and period, excluding the prior-year comparison.

Both files use the columns from the UTF-8 import templates. PortView follows [OWASP’s CSV guidance for Excel](https://owasp.org/www-community/attacks/CSV_Injection) by prefixing formula-like references with a tab inside the quoted field. Import preview trims this tab. When reimporting a large export, split it into files within the import limits (1 MiB and 5,000 data rows by default), each with the same header. Duplicate checks still apply.

The API accepts optional `date_from`, `date_to` and `currency` filters on `GET /cash/export` and `GET /income/export`. Cash accepts `kind` (`deposit` or `withdrawal`). Income accepts `ticker` and `kind` (`dividend` or `distribution`). Both return a CSV attachment or HTTP 204 when no entries match.

**Running balances.** Each day starts with deposits, followed by trades in execution order, net income on the payment date and withdrawals. Purchases include fees and sale proceeds are net of fees. Each trade’s cash movement rounds to cents once. Splits do not move cash. The assistant can read totals by currency and date without transfer references or operator names.

**Corrections.** Void a transfer with a reason and record its replacement. If reducing a deposit would leave a shortfall, record the correct funding first. PortView rejects withdrawals and deposit voids that would leave a negative closing balance on the effective date or any later day. Trade imports, corrections, rollbacks and income changes update cash automatically. A negative daily close or oversold position prompts a review. Cash shows net movement until the history is corrected.

**Portfolio value.** Open **Dashboard → Portfolio value over time**. Choose a currency and period. **Value vs deposits** compares holdings plus cash with cumulative deposits less withdrawals since inception. **Holdings and cash** shows the two balances separately. Open **Valuations by date** to check transfers and closing balances, including dates before the first trade and after the last sale.

**Investment change** equals closing value minus opening value, less deposits and plus withdrawals during the period. For example, opening with $500, withdrawing $50 and closing with $470 gives a $20 gain. The opening value uses the previous day's close or zero at inception. The separate **Holdings value and cost basis** chart and time-weighted returns exclude idle cash.

PortView uses the latest stored close available on each date, adjusted for splits. The chart includes price changes, ledger activity, splits and the period boundaries. Stale prices are marked in the table. A missing close leaves a gap in holdings and total value. A negative daily cash balance or an oversale hides cash and totals from that date until the ledger is corrected. If either boundary is incomplete, investment change is unavailable.

The authenticated, read-only `GET /portfolio/value-history` endpoint accepts `currency` (default `AUD`) and `period` (`1m`, `3m`, `ytd`, `1y` or the default `inception`). It rebuilds the series from active records through today's market date.

**Audit history.** Open **Trades → Audit history** to see the actor, timestamp, reason where required and details for manual entries, imports, corrections, rollbacks, payments, transfers, voids, splits, reversals and allocation targets recorded since this feature was installed. Earlier imports retain their original batch history. All signed-in users can read the audit history. Only Operations can change trades, payments, transfers or corporate actions.

**Prices are stored, not fetched live.** A job saves each security's closing price from Yahoo Finance on weekdays. The pages only read stored prices, so they keep working if Yahoo is unavailable.

**Price coverage.** A close is stale after more than three weekdays, measured against the market date or the selected historical date. Weekends are excluded and weekday public holidays count. Stale closes remain in valuations. Missing prices leave market value, unrealised results and allocation partial. Total P&L stays unavailable until every open position has a price. Closed positions retain realised P&L and do not count towards coverage.

**Each role has its own permissions.**

| Role              | View portfolio | Export trades, positions, broker differences, cash and income | Manage trades and catalogue | Upload research | Save allocation targets |
| ----------------- | -------------- | ------------------------------------------------------------ | --------------------------- | --------------- | ----------------------- |
| Operations        | Yes            | Yes                                                          | Yes                         | Yes             | Yes                     |
| Portfolio Manager | Yes            | Yes                                                          | No                          | No              | Yes                     |
| Analyst           | Yes            | No                                                           | No                          | Yes             | No                      |
| Personal          | Own            | Yes                                                          | Own trades only             | No              | Own                     |

Self-service registration always creates a Personal account. Personal accounts manage their own cash, trades, income, corporate actions, imports, targets and audit history. The other three roles continue to share the original portfolio. Only team accounts can open research or the assistant. All portfolios use the same security catalogue and closing prices.

**The code is layered.** A route calls a service, and a service uses the models. Routes hold no business rules and services hold no HTTP code.

### Account and preferences

Open your name in the header or under **Menu** on a smaller screen. The Account shortcuts take you to **Sign-in & sessions**, **Password**, **Email alerts** and **Report schedules**. Expand **Your permissions** to check which changes your role allows. Choose **Notification preferences** to adjust the bell independently of email.

### Two-factor authentication

Passkeys are optional. Open **Account → Two-factor authentication → Set up a passkey** on a personal account. Name the device, confirm your password and follow the browser prompt. Save all eight recovery codes somewhere you can access if you lose your device. PortView shows them once and stores only their hashes. The shared demo accounts and accounts in `PASSWORD_LOCKED_EMAILS` cannot manage passkeys.

On your next sign-in, enter your password and select **Verify passkey**. If your device is unavailable, choose **Use a recovery code**. Save the replacement code PortView gives you after sign-in. The code you just used no longer works.

- **Add a backup device** while you have your current passkey. To add another passkey or remove one, confirm your password and verify an existing passkey.
- **Lost your only device?** After signing in with a code, use your password and another code to turn off two-factor authentication in Account. Set up a new passkey and save the new codes. A password reset keeps two-factor authentication enabled. Without a passkey or a recovery code there is no self-service way back in.
- **Lost your list of codes?** Select **Replace recovery codes**. Confirm your password and verify a passkey or a remaining code. The new list replaces every previous code.

Changes to passkeys or recovery codes in Account end your other sessions. If SMTP is configured, PortView emails you about these changes and any sign-in using a recovery code. These emails never include recovery codes.

### Active sessions

Open **Account → Active sessions** to see your current session and other valid sign-ins, newest first. Select **Refresh** to check for changes. Each row shows the sign-in and expiry times in your local time zone. A session stays on the list until it ends or expires, even if you close that browser.

Choose **Sign out** beside a session to end it. If you have several other sessions, you can choose **Sign out all other sessions**. Both actions ask for confirmation and keep this session active. The signed-out browser must sign in again on its next protected request. Accounts in `PASSWORD_LOCKED_EMAILS` can only see their current session.

Browser and operating system labels are estimates based on the sign-in request. The session table stores the short label without the raw browser header or IP address. The API uses a separate reference for each other session and never returns the session cookie or its internal ID in the list.

### Security activity

Open **Account → Security activity** on a personal account. Events appear newest first in your local time zone. Filter by successful or failed sign-ins, password changes and resets, passkey changes, recovery codes or sessions. **Refresh** returns to the latest matching events. When you end other sessions, the history shows how many ended and which browser requested the change.

**New browser** means PortView did not recognise the browser cookie for this account. Expect this on your first sign-in after deployment. Clearing cookies, private browsing, changing accounts or going 90 days without signing in can also trigger it. A password change or reset clears recognition across your browsers.

With SMTP configured, a successful sign-in from an unfamiliar browser sends an email with the browser label and time in UTC. Using a recovery code on a new browser sends one combined notice. A failed attempt or an unfinished passkey prompt sends no email. If you don’t recognise a sign-in, check **Active sessions**, sign out other browsers and change your password.

`GET /auth/security-activity` returns only the signed-in user’s events. PortView skips shared demo accounts and addresses in `PASSWORD_LOCKED_EMAILS`. Activity stays separate from portfolio audit history.

Each event includes a short browser label. For successful sign-ins, PortView stores an account-specific hash of the random browser cookie. The cookie survives sign-out and cannot grant access. History omits IP addresses, raw browser headers, session tokens, passwords and recovery codes.

### Global search

After signing in, select the magnifying glass in the header or press `⌘ K` or `Ctrl K`. The shortcut is disabled while you edit a field or use another dialog. Leave the field blank for quick links, or try one of these searches.

- Enter `BHP` or `BHP.AX` to open the security or manage it on your watchlist. Operations can also open **Record trade**. Both forms start with the ticker selected and require you to save any changes.
- Combine search terms such as `materials equity` to filter active securities by name, sector or asset class. Use **Security catalogue → Archived** to find archived tickers.
- Try `dividends`, `drawdown` or `notification settings` to jump to a page. Assistant and Research appear only when AI is enabled for your account.
- Enter a view name or try `saved views`. Add `holdings` or `trades` to narrow the results.

Use the up and down arrows to move through the first 12 matches. Press Enter to open a result or Escape to close search. On touch screens, tap a result.

PortView loads active securities and your saved views separately when you open search. It filters both in the browser, so typing sends no search terms to the server. If one list fails to load, you can still search pages and any available results. Select **Try again** to retry without clearing your search.

### Reviewing holdings

**Holdings** opens as a table on wide screens and as cards below 1280px. Switch between **Table** and **Cards** without losing your filters, selected date or sort order. Expand **Position details** on a card to see additional fields. Use **Filters** on smaller screens to change the sector, asset class, closed positions or **As at** date.

Choose **Columns** to select fields for both layouts. Security stays visible. Hiding the sorted column restores ticker order. Choose **Show all** and **Apply columns** to restore every field.

- The summary shows matching positions separately for each currency. Market value and unrealised P&L are marked partial when only some open positions have prices.
- **Day change** compares the latest close through the selected date with the previous weekday’s close, adjusted for stock splits. Monday uses Friday. A dash means no comparison is available, including stale prices, closed positions and gaps such as market holidays.
- **Weight** measures each position’s share of all priced holdings in its currency, excluding cash. Filtering the list leaves these weights unchanged.

### Security details

Open a ticker to see its latest stored close, day change, position, corporate actions and trade history. Price information remains available even if you have never held the security or have sold all its units.

- Select **1M**, **3M**, **6M**, **1Y** or **All** to review prices through the latest stored close. The change compares the first and last closes shown and excludes cash income. **View chart data** lists the exact dates and prices.
- Closing prices reflect recorded splits. **Show trades** marks buys and sells at the close on the trade date or the nearest earlier close in view. Each marker describes the original quantities and execution prices. Trades before the first close remain in the ledger.
- Filter **Trade history** by side or date, sort it and page through 25 trades at a time. The chart stays independent of those filters. Users with export permission can download all matching trades for that ticker.

### Personal saved views

Filter and sort the records on **Holdings** or **Trades**, then select **Saved views → Save current view**. Give the view a unique name of up to 60 characters and select **Save view**. Each personal account can store 20 views across both pages. Shared demo accounts can still filter and sort the tables.

- **Holdings** remembers your column choices, ticker or name search, sector, asset class, closed positions setting and **As at** date. Leave the date blank to see the latest positions. The layout adapts to the screen when you reopen a view.
- **Trades** remembers the ticker, side, date range and sort order. A saved view opens on the first page. CSV exports use the current filters and sort order across all matching trades.

Open a view from **Saved views** on either page, a dashboard pin, global search or a browser bookmark. The link contains only the view ID and requires the same account. Each visit loads the latest records for the selected dates. Saving or deleting a view leaves the portfolio unchanged.

When you change a filter, column or sort order, **Modified** appears. Choose **Reset** to restore the saved settings or **Exit view** to leave the view. In **Saved views**, choose **Update view** to rename it or save your changes, **Save as new** to keep a copy, or the bin icon to review and confirm deletion. If another session changed the view, reopen the latest version before updating it.

### Personal dashboard

The Dashboard shows portfolio value, cash balance and net deposits separately for each currency. **View cash activity** opens the matching ledger. When the account holds more than one currency, the Cash page filters to the currency you selected.

In **Portfolio mix**, choose **Assets** to compare holdings with cash or **Positions** to see each security’s share of the total, including cash. Select a ticker to review its price history. For more than four open positions, the three largest are shown individually and the rest are grouped under **Other**.

The mix requires a positive portfolio value, at least one open position, complete cash history and a price for every open position in that currency. Stale prices are flagged. Missing prices leave the full value unavailable. Cash-only balances still appear without a chart.

On a personal account, open **Dashboard → Customise**. Shared demo accounts use the default layout.

1. Select any of the five charts and use the up and down arrows to change their order. Portfolio health, balances and warnings stay visible even if you hide every chart.
2. Choose **Pin a saved view** to add a Holdings or Trades shortcut. Use the arrows to reorder pins or the cross to unpin a view. Renaming or deleting a saved view also updates its shortcut.
3. Select **Save changes** to use the layout across devices. **Cancel** discards the draft. To start over, choose **Restore defaults** and save. This restores the original chart order and removes the pins while keeping your saved views.

Charts appear when the underlying data is available. A drawdown link temporarily opens Performance even if you have hidden it. If another session saves a layout while you are editing, select **Reload latest** to discard the older draft and review the new layout.

### Getting started

Choose **Open setup guide** on the dashboard. The progress ring counts completed checks. The guide opens the first unfinished step and lets you revisit any check. It reads your portfolio and never adds, edits or imports records for you.

1. **Opening cash** checks for deposits in each traded currency and flags earlier cash shortfalls. In **Cash**, compare transfers with your broker statement. Operations can use **Record transfer → Deposit** for a missing deposit or **Import CSV** for several transfers.
2. **Trade history** includes closed positions and flags sales that exceed the units held. Operations can use **Record trade** for a single execution or **Import CSV → Preview trades** to check a file for duplicates before confirming the import.
3. **Market prices** checks open positions for stale or missing closes. See **Holdings → Market data** for affected tickers and dates. The guide reads stored prices. **Refresh checks** does not request new prices from the provider.

Use **Back to setup guide** after each task to recheck the portfolio. Analysts and portfolio managers can review the records and ask Operations for changes. Passing these checks does not guarantee that every transaction matches your statement.

Choose **Dismiss** on the dashboard at any time or **Finish guide** once all checks pass. Personal accounts remember this choice across devices. Demo and password-locked accounts remember it only for the current session. Reopen **Getting started** from **Account** or search for `onboarding`.

### Data quality

Open **Dashboard → Portfolio health → Data quality**, choose **Review data quality** in the setup guide, or search for `data quality`. The queue starts with the earliest cash shortfalls and oversold trades, followed by missing prices, stale prices and missing deposit records.

Select **Critical** or **Warnings** to filter by priority. The totals at the top cover the whole portfolio. The **Cash**, **Trades** and **Prices** counts reflect the other filters across all pages. Search by ticker (with or without `.AX`), security name, trade number, currency or issue. **Clear filters** restores the full queue.

Choose **Blocks returns** to investigate why returns including cash are unavailable. A stale close is a warning because PortView can still display a holding's value, but it blocks returns for that currency. A missing deposit record alone does not. Links from **Portfolio value over time** select the affected currency and show issues that block returns.

| Finding | What to check |
| --- | --- |
| Cash shortfall | Review cash history on the first day that closed below zero. Compare deposits, withdrawals, trades and fees with your statement. A later deposit can restore today's balance while leaving an earlier shortfall. |
| No deposit recorded | Check the original funding for the trading currency. A same-day sale can cover a purchase without a deposit on file. |
| Oversold | Review the highlighted sale and the units available at execution, including earlier purchases and splits. If several sales are affected, start with the first and recheck. |
| Missing or stale price | Open the security's price history. A missing close prevents valuation. A close more than three weekdays old remains visible with its date. Operations can verify the ticker in the catalogue. |

Historical cash is read-only. Choose **Show current cash** to return to the selected currency. Use the actual dates and amounts on your statement. A shortfall alone cannot tell you which transaction is missing. After a cash import or rollback, PortView rechecks cash issues automatically. **Retry check** repeats only the check if it fails.

Choose **Back to data quality** to recheck the record and restore your filters. PortView takes you back to the issue if it is still listed, even if it has moved to another page. If the issue has changed and your filters hide it, choose **Clear filters to see it**.

**Recheck** compares the latest saved records with the previous check. The signed-in `GET /portfolio/data-quality` endpoint checks active records through the current market date and prices for open positions. It leaves the ledger and alert history unchanged and does not fetch new market prices. A clear report cannot rule out an omitted transaction or a gap in historical prices.

### Security catalogue

Open **Security catalogue** from Trades, Holdings or Watchlist. Search by ticker (with or without `.AX`), name, sector or asset class. Use the sector and asset class filters to narrow the list. The coverage counts follow those filters and the search across all pages. Archived listings are counted separately and excluded from the current price percentage.

Select a coverage count to filter by status. Choose **View → Missing or stale prices** to review both kinds of price gaps together. **Latest close** uses the same split adjustments as the price history. A price more than three weekdays old is **Stale**. A dash means there is no stored value for that field. **Refresh** reloads stored data without contacting the price provider.

Use a table heading or **Sort by** in Cards to order all results before paging through 25 at a time. On a phone, open **Filters and sort** to change the order or filters. Open a ticker for its price history, then choose **Back to catalogue** to return to the same filters, layout and page.

1. As Operations, select **Add security**. Verify the ASX listing and AUD currency before saving. Enter the ticker with or without `.AX`, the security name, sector and asset class. PortView checks format and duplicates. It does not verify listings live.
2. Select **Record trade** or **Manage on watchlist** to open the corresponding form with this ticker selected. The next scheduled weekday refresh requests prices. Until a close arrives, the catalogue shows **Missing**. Check the refresh log if this persists.
3. Use **Edit** to correct the name, sector or asset class across current and historical views. Ticker and currency stay fixed. Changes require a reason and appear in **Trades → Audit history**.

**Archive** removes an unused ticker from selection and future price refreshes. The benchmark, current allocation targets and securities linked to trades, income, corporate actions, research, watchlists or alert history are protected. Use **Archived → Restore** to resume tracking with the same ID and price history. If another operator changes a row first, close the editor and refresh before retrying.

### Personal watchlists

All roles can use **Watchlist → Add security** to follow a ticker from the catalogue. Choose **At or above** or **At or below** to set a price in the security’s currency. Choose **Watch without a target** to clear it. Only the signed-in user can see or change their list. Watchlist changes leave trades, holdings and allocation targets untouched.

Select a summary count to filter the list, then search by ticker or name. **Needs attention** includes stale or missing prices and targets that need a split review. A security without a target can also need a price check. Switch between **Table** and **Cards** to keep the same search, filter and order.

**Day change** compares the latest close with the previous weekday’s close, both adjusted for splits. A dash means the latest price is missing or stale, or there is no comparable pair of closes. **Nearest target** sorts pending targets by the size of the percentage move needed in either direction. A shorter bar means a smaller move. The scale uses the largest pending move across your watchlist even while filtering. Securities without a comparable value sort last in either direction.

PortView checks the latest stored daily close when you open or refresh the watchlist or dashboard. A target remains marked as reached while the close meets the condition, including equality. Stale or missing prices pause the check. After a split or consolidation is recorded or reversed, review the price per unit and save the target again.

### Price alert history

Open **Watchlist → Alert history** or select the unread count on Watchlist or Dashboard. Alerts are grouped by closing date. Search for part of a ticker across all pages and choose **All alerts** or **Unread**. Each alert keeps its original close, currency and target, even if you later edit or remove the target. Opening the page leaves alerts unread. **Mark page as read** affects only unread alerts visible on that page.

`GET /watchlist/alerts` accepts `ticker`, `unread_only`, `limit` and `offset`. The ticker search ignores case and matches literal fragments. The unread count is scoped to that search.

The weekday price job checks new closes in date order, including while you’re signed out. Saving a target that is already met doesn’t create an alert. Once a target is reached, a close must move outside the condition before it can trigger again. A retry skips previously checked dates, and corrections to those dates don’t rewrite alerts. Only closes that are still current at refresh time are eligible.

### Watchlist emails

Select **Price alert emails** on Watchlist to open the setting in Account. Delivery is off by default. PortView sends the ticker, closing price, target and date to your account address. Opening an email leaves your unread count unchanged. Turning email off cancels pending deliveries. Turning it back on starts with the next new alert.

The sender skips stale, missing or corrected closes, changed or removed targets, and targets awaiting split review. Your in-app history stays available even if delivery fails.

### Portfolio report centre

Open **Dashboard → Reports** or **Account → Portfolio reports → Preview and history**. Choose **Weekly** or **Monthly** to see the latest completed period. Step through earlier periods or pick any date within one and select **Go**. **Print / Save PDF** uses the displayed figures across all currencies. Previews work without email settings or a subscription and never send mail.

Each currency has its own statement link. For example, **View AUD statement** opens the same period in Australian dollars. Use **Statement** in the report navigation for the default period, or **Email preferences** to open your report schedules.

**Delivery history** (**History** on phones) shows only your scheduled emails, including the outcome, number of attempts and next retry when applicable. **Sent** means the mail server accepted the message. History starts when this version is deployed and remains available if you disable a schedule. **View period** and links in emails rebuild the report from current records, so later corrections can change the figures.

### Scheduled portfolio reports

Open **Account → Portfolio reports** to enable either or both schedules. Each starts off and sends only to your account address. Your first report covers the week or month in which you subscribe. The schedule follows `MARKET_TIMEZONE` (Australia/Sydney by default), including daylight saving changes.

| Report | Period covered | Scheduled delivery |
| --- | --- | --- |
| Weekly | Monday through Sunday | The following Monday at 8 am |
| Monthly | First through last day of the calendar month | The first day of the next month at 8 am |

Each currency has its own summary. Closing value includes cash. Rankings use statement profit and loss for the period, including fees and net dividends and distributions. Time-weighted returns exclude idle cash. The adjusted benchmark needs a close for every valuation date. Drawdowns use peaks within the report period. Allocation checks use the plan saved at period end, or a 25% concentration limit without a plan.

The report flags missing or stale prices and gaps in funding or trades. It omits unsupported figures. PortView skips reports when the portfolio has no ledger history. Turning a schedule off cancels its pending retries and leaves your other subscriptions unchanged.

### Portfolio health and alerts

Open **Dashboard → Portfolio health**. Choose a severity to filter the list, or use **View alerts** to see everything. After correcting a record or updating prices, select **Refresh dashboard** to rerun the live checks. This leaves saved history and email delivery unchanged.

| Severity | What triggers an alert |
| --- | --- |
| Critical | A missing close for an open position, sales beyond the units held, or a negative end-of-day cash balance, including a historical shortfall. |
| Warning | A stale close, a holding above its concentration limit, or a current drawdown at or above your limit. |
| Review | An allocation at least the saved number of percentage points away from target, including cash and target holdings with zero units. |

Checks run when you load or refresh the dashboard. The authenticated `GET /portfolio/health` endpoint reads the ledger and market data. It reports unavailable checks separately and keeps currencies separate. Allocation checks require current prices for open positions, reliable cash and trade history, and a positive portfolio value. Drift uses saved targets only.

Choose **View alerts** or **View checks** to change your drawdown limit (default 10%, range 0.01–100%). The limit follows your personal account across devices. If you previously set a browser-only limit, set it again once. PortView cannot tell which account saved the old value. Demo and password-locked accounts can try a temporary limit on the dashboard.

**View drawdown** opens total return since inception. Drawdown checks need an open position, a single trading currency, current prices, no overselling and at least two valuations. The latest valuation must include the most recent trade.

### Personal health alert history and emails

Open **Health alert history** from the dashboard or Account. Alerts are grouped by opening date. Combine **Active** or **Resolved** with an issue type to narrow the history. Each price refresh records new issues, updates ongoing ones and marks cleared issues as resolved, even when you are signed out. **Awaiting data** means a previously active issue could not be checked. It stays active until a later check can confirm the outcome. A resolved issue that returns opens a new alert.

In **Account → Portfolio health alerts**, select the issues you want emailed to your account address and choose **Save alert settings**. All seven categories start off. You receive one summary for new matching issues per refresh. Subscribing does not resend open alerts. Clear the selections and save to stop delivery and cancel pending emails. Your history remains available.

The authenticated `GET` and `PATCH /portfolio/health/preferences` endpoints read and update your settings. `GET /portfolio/health/alerts` supports `status=active`, `status=resolved`, `kind`, `limit` and `offset`. Omit the status to see all alerts of the selected kind. Shared demo and password-locked accounts have live checks only.

### Notification centre

Open the bell in the signed-in header to preview the five latest notifications from the categories you’ve enabled. Choose **View all notifications** to visit `/notifications`. The inbox groups events by local calendar day. Older price alerts without a timestamp keep their recorded closing date. Opening the preview or following a link leaves the read status unchanged.

Combine a category and **Unread only** with **All dates**, **7 days** or **30 days**. Both shorter periods include today. On small screens, open **Filters** to change the selection. **Clear filters** restores the full history on the first page. The links between the inbox, price alerts and health alerts let you review the underlying records.

Open **Bell → Preferences** or **Account → Notification preferences** to customise the bell across your devices. Personal accounts can pause **Portfolio health**, **Watchlist** and **Reports** individually for 1, 8 or 24 hours. To silence a category indefinitely, select **Mute until resumed**. Choose **Save preferences** to apply your changes. Account security stays on. Shared demo accounts and accounts with locked passwords use the default settings.

The badge counts unread items in enabled categories. Paused and muted items stay in the full inbox and keep their read status. When a pause expires, any items still unread count towards the badge again on the next refresh. To resume early, choose **Show in bell** for one category or **Show all in bell** for all categories, then save. Expand **Email preferences** to manage the same alert settings and report schedules available in **Account**. Changing the bell leaves email delivery unchanged.

Use **Mark as read** or **Mark as unread** on individual items. **Mark all as read** covers all pages matching the selected category and date range, up to the time the inbox was loaded. Newer notifications stay unread. The bell and open inbox refresh once a minute while the tab is visible and when you return to it. **Refresh** checks immediately.

Watchlist and the inbox share the same price alert read status. Reading a health alert leaves its active or resolved status intact. Scheduled reports appear once delivery has finished or been skipped. For pending retries, open the report delivery history. Personal accounts also see failed sign-ins, new browsers, recovery code use and account changes from the last 90 days. Routine sign-ins and sign-outs stay in **Account → Security activity**. The inbox works independently of email preferences.

The signed-in API provides `GET /notifications/unread` for the full `unread` count, `bell_unread` and `muted_categories`. The full list at `GET /notifications` accepts `category` (`health`, `watchlist`, `reports` or `security`), `since`, `unread_only`, `limit` and `offset`. Send `since` as an inclusive timestamp with its time zone offset. For date-only crossings, the calendar date of `since` is inclusive. Add `bell_only=true` to exclude muted categories before pagination.

Use `PATCH /notifications/{notification_id}` with a boolean `is_read` for one item. For `POST /notifications/read-all`, send the page's `as_of` timestamp as `through` and include the same `category` and `since` filters used to load the inbox.

`GET /notifications/preferences` returns `can_manage` and active mutes. A null `muted_until` means the category stays muted until resumed. Send only changed categories to `PATCH /notifications/preferences`, for example `{"changes":{"health":"pause_8h","reports":"mute"}}`. Supported actions are `resume`, `pause_1h`, `pause_8h`, `pause_24h` and `mute`. The server calculates expiry from the time of the update.

### Allocation and rebalancing

Open **Allocation** and choose a currency. The summary shows the value of your holdings and cash. Switch **Portfolio mix** between **Current**, **Target** and **Projected** to compare the latest valuation with the plan and the result of simulated trades. Select a chart segment or its legend entry to follow it across views. With more than four securities, the chart groups smaller positions under **Other** and always shows cash separately.

In **Portfolio weights**, search by ticker or sector, filter by drift, concentration or price issues, and sort the table or cards. The bars show current weights and the markers show targets. Filters change the list only. The chart, simulations and price scenarios always use the full portfolio for the selected currency.

Choose **Preview targets** or **Edit targets**. The first preview starts from current weights where available. Add securities in the same currency and enter percentages. A zero target models a full exit. The cash target updates as you type. **Use current weights** resets security weights while keeping your alert limits. Choose **Preview rebalance** to review trades and remaining cash before saving or discarding the draft.

- **Weights** include cash and open holdings in the selected currency. PortView makes no currency conversions. A position at 35% with a 30% target has +5 percentage points of drift. By default, alerts flag absolute drift of at least 5 percentage points and individual securities above 25%. Both limits are editable and control highlighting and dashboard alerts.
- **Simulation** values sales first, then uses available cash above the cash target to fund the largest shortfalls first. Trades round down to whole units except for full exits. Rounding can leave cash above or below target. Estimates use split-adjusted closing prices and exclude fees, tax and price changes. PortView never places orders, creates trades or moves cash from this page.
- **Data checks** pause simulations for missing or stale prices on holdings or target securities, oversold positions, incomplete funding or a zero portfolio value. Review the affected prices, trades or cash history. Record the actual opening deposit on **Cash** if funding is missing.
- **Saving** updates targets and alert limits for that currency in your portfolio. Every signed-in user can preview. Personal accounts save their own targets. Operations and Portfolio Managers can save team targets. **Trades → Audit history** shows each revision. If someone saves a change first, reload the latest plan before editing again. The assistant can read current weights, saved targets, warnings and drift. Its allocation tool omits names, drafts and simulated trades.

The authenticated API provides `GET /allocation?currency=AUD`, `POST /allocation/preview` and `POST /allocation`. Submit the current plan revision with each preview or save. Percentages and percentage points use a 0–100 scale.

### Price scenarios

Open **Allocation → Price scenarios** and choose a currency. The example starts with a 10% fall in all holding prices. Pick a preset or enter a change between −100% and +100% with up to two decimal places. Use **Add a sector or holding** to set a different change for part of the portfolio. A holding’s change takes priority over its sector, and a sector’s change takes priority over the market. **Reset scenario** clears the exceptions and sets the market change to zero.

With saved targets or an unsaved preview, PortView shows both portfolios under the same assumptions. Use **Preview targets** or **Edit targets** to compare another allocation. The rebalance happens first at stored closing prices, using the simulated trades and remaining cash. Each price change then applies to the value of that holding. Cash stays fixed. Each holding’s gain or loss rounds to cents before summing. The comparison shows the difference in money and percentage points relative to the same starting value.

For example, a portfolio with $800 invested and $200 in cash would be worth $920 after a 10% price fall. With $900 invested and $100 in cash after rebalancing, the same fall would leave $910. The difference is −$10, or −1 percentage point.

Scenarios use one currency and require current prices, a positive portfolio value and complete funding. They exclude new income, fees and taxes. Changes stay in the browser until you refresh, switch currency or leave Allocation. Saving targets never saves the price assumptions. No trades or cash transfers are recorded.

### Portfolio statements

Open **Dashboard → Statement**. The default covers the current month to date in AUD. On small screens, expand **Period & currency**. Choose a preset or enter an inclusive date range, select a currency and choose **Apply filters**. All signed-in users can use **Print / Save PDF**. Operations and Portfolio Managers can also select **Export positions CSV** when the statement has positions.

- **Reconciliation.** Opening value uses holdings and cash at the close before the first day. Add deposits, subtract withdrawals and add period P&L to reach closing value. Period P&L includes trade fees and net income paid during the period, even after a sale. Positions include full exits and trades opened and closed within the period.
- **Data quality.** Stale prices remain visible with their dates. A missing price, an oversold position or incomplete funding leaves affected figures blank in the CSV and marked with a dash on screen. Check the warnings before using the totals.
- **Position search.** Filter the table by ticker or company. The totals, PDF and CSV include every position in the selected statement. You can bookmark a period and currency or return to a previous selection with the browser’s Back button.
- **Exports.** The PDF uses the displayed statement. The CSV contains position details, prices, dates and data quality flags. It omits user details and transfer references. If the report changes before export, refresh the statement and review it again.

The authenticated API accepts `date_from`, `date_to` and `currency` on `GET /portfolio/statement`. Supply the same filters and the returned `version` on `GET /portfolio/statement/positions.csv`. Both endpoints are read-only.

### Broker reconciliation

Go to **Dashboard → Statement**, apply the closing date and currency, then select **Compare with broker**. Choose a complete positions CSV, enter the broker’s closing cash balance or provide both. Select **Compare balances**. Every signed-in role can run this check in the browser. PortView keeps broker data in the current tab, leaves the ledger unchanged and excludes the comparison from printed statements.

Use **Download CSV template** for a blank file, or export positions from PortView to compare two snapshots for the same closing date. This example covers two positions at the close of 31 March 2026.

```csv
ticker,quantity,currency,as_of
BHP,100.5,AUD,2026-03-31
CBA,20,AUD,2026-03-31
```

- Use a UTF-8 CSV up to 1 MB with at most 5,000 rows and one row per ticker. Accepted ticker headings are `ticker`, `symbol`, `code` and `asx_code`. Quantity headings are `quantity`, `units`, `shares` and `closing_units`. AUD tickers can have a `.AX` suffix. Use up to six decimal places for units and two for cash.
- The `currency` and `as_of` columns are optional. If present, every row must match the statement currency and end date (YYYY-MM-DD). If omitted, verify these yourself. Remove unused columns from the template. Trade history and duplicate tickers are rejected.
- **Difference** is the broker balance minus the PortView balance. A missing position counts as zero. Closed positions with zero units on both sides are skipped. **Check ledger** flags oversold positions or unavailable cash. A cash-only check skips holdings. A positions-only check skips cash.
- **Search balances** by ticker, PortView company name or cash. When both cash and positions are present, use **Balance type** to focus on either. Under **Comparison status**, select **Needs review only** to hide matches or choose a specific result such as **Broker only**. These filters apply across every page and leave the statement search and totals unchanged.
- **Export differences CSV** is available to Operations and Portfolio Managers. It saves all rows needing review under the current filters, across all pages. The file includes the closing date, currency, cash or units, ticker, PortView name, both balances, difference and status. Matches are excluded. **Check ledger** rows leave the unknown PortView balance and difference blank. The file is created in the browser and omits extra columns from the broker file.
- Review trades and cash in a new tab, then refresh the statement and compare again after corrections. **Clear filters** restores all balances. **Clear**, closing the comparison, changing the statement filters or refreshing the statement removes broker data from the page. Downloaded files remain on your device.

### Money-weighted returns

Open **Dashboard → Portfolio value over time → Returns including cash**. Choose a currency and period. Both returns include the same holdings and cash. For example, if $200 of shares gain 6% and $100 stays in cash, the account gains $12 on $300, or 4%. The separate **Performance** chart measures the invested positions.

- **Money-weighted return** uses dated cash flows. Open **Cash flows used for XIRR** to see opening value and deposits as negative amounts, and withdrawals and closing value as positive amounts. PortView combines flows on the same date. Trading costs, dividends and distributions already affect the closing value.
- **Time-weighted return** links returns between net transfers. Each transfer uses the closing balance before adding the net transfer. When the account starts from zero, the first net deposit supplies the starting capital.
- **Dates and annualisation.** The opening value is dated the day before the selected period. A new account starts with its first funding date. A full withdrawal can end the calculation early. The dashboard shows the return over the measured dates and adds annualised rates after 365 days. Weekly and monthly reports show the period’s money-weighted return. See [Microsoft’s XIRR calculation](https://support.microsoft.com/en-us/excel/functions/xirr-function) and [CFA Institute’s short-period example](https://www.gipsstandards.org/standards/gips-standards-for-firms/gips-standards-handbook-for-firms/).
- **Unavailable rates.** Check funding, sales and prices at the period boundaries. Time weighting also requires a current valuation on each net transfer date. XIRR needs net flows of opposite signs on different dates. PortView withholds a result if it cannot verify a unique rate, including cases where modelled withdrawals exceed the balance before a later deposit.

The `returns` field on `GET /portfolio/value-history` includes the two rates, dates, signed cash flows and reasons for missing results. Rates are decimal fractions. The flow list excludes transfer references and user details.

### Performance

On the Dashboard, use **Price return** for trading and price changes alone, or **Total return** to include recorded net dividends and distributions. The selected period applies to the chart, the breakdown and the comparison. The API defaults to price return. Use `GET /portfolio/performance?basis=total` to include income.

- **Time weighting.** PortView subtracts net purchases from the closing market value, adds any income for that valuation and divides by the previous market value to get the daily growth factor. The first investment uses its purchase cost as the starting value. PortView multiplies daily factors across the period. A split changes units and leaves cash flows unchanged.
- **Payment dates.** Each active receipt counts once at the first valuation on or after payment. Voiding a payment removes it from the calculation. Payments after the last valuation wait for the next one. PortView flags receipts from before portfolio history or without a price for the security at the relevant valuation. While the portfolio is fully sold, later payments use the final sale proceeds plus any intervening income as their base.
- **Contribution.** The difference between total and price return is the income contribution in percentage points, including compounding. Net income shows the cash amount counted during the period. For example, if a $1,000 holding closes at $980 and pays $20 on the same day, price return is −2%, income adds 2 percentage points and total return is 0%.
- **Benchmark.** Price return uses the configured benchmark’s closing prices. Total return uses [Yahoo Finance’s adjusted closes](https://ca.finance.yahoo.com/quote/VAS.AX/history/) for the benchmark (VAS by default). The comparison requires a matching currency and an adjusted close on every portfolio valuation date in the selected period. Benchmark adjustment timing can differ from the portfolio’s net payment dates. Neither view creates trades or reinvests cash.

### Return contributions

Open **Dashboard → Performance → Contributions**. Select a period and either **Price return** or **Total return**, then switch between **Holding** and **Sector**. Each view breaks down the same portfolio return. For example, contributions of +4 and −1 percentage points (pp) explain a +3% portfolio return. A holding’s contribution depends on its size and its performance.

- For each valuation, PortView subtracts the previous value and net trade flows from the closing value of each holding. Trade fees reduce gains. Total return also includes net payments on their matched valuation dates. The income column shows amounts already included.
- PortView divides each gain by the same capital used for the daily portfolio return and scales it by the portfolio growth through the previous valuation in that period. This [base-period adjustment](https://quantdare.com/linking-impact-in-divergence-attribution/) accounts for compounding. Sector totals use current sector classifications and unrounded contributions. Displayed values may differ slightly due to rounding.
- Since inception includes the first valuation. Other periods start after the selected opening close. Positions sold during the period and income paid after a sale can still contribute. The view flags missing and carried-forward closes. Deposits, withdrawals and idle cash are excluded.

The authenticated endpoint `GET /portfolio/contributions?basis=total&period=3m` uses the same periods as performance. The default is price return since inception. It returns fractional contributions and requires a single portfolio currency. The dashboard and read-only assistant tool show contributions in percentage points.

### Risk and drawdown

Open **Dashboard → Performance → Risk & drawdown**. Select a period and choose **Price return** or **Total return**. The period buttons show investment returns. The risk summary and chart use the same time-weighted growth series. Deposits and withdrawals leave the series unchanged.

- **Drawdown** measures how far growth has fallen from its highest level in the selected period. Each period starts with a fresh peak. Since inception also considers the original investment before the first close. When the first close shows a loss, the chart uses that first valuation date for the opening peak. [CFA Institute explains the peak-to-trough measure.](https://blogs.cfainstitute.org/blog/2013/02/12/sculpting-investment-portfolios-maximum-drawdown-and-optimal-portfolio-strategy/)
- **Recovery** occurs at the first valuation back at or above the peak. For example, a fall from 100 to 80 followed by a rise to 90 gives a maximum drawdown of −20% and a current drawdown of −10%. Recovery time runs from the trough to recovery. Total duration runs from the peak to recovery or the latest valuation for an ongoing decline. All durations use calendar days.
- **Annualised volatility** uses the sample standard deviation of consecutive close-to-close returns multiplied by √252. See [Volatility Metrics for Mutual Funds](https://www.dol.gov/sites/dolgov/files/ebsa/researchers/analysis/retirement/volatility-metrics-for-mutual-funds.pdf#page=7). Drawdown needs two valuations. Volatility needs at least two returns from positive starting values. PortView withholds volatility if any gap exceeds seven calendar days or the average gap exceeds two. Short histories, carried-forward prices and flat periods after a sale can affect estimates.
- **Benchmark risk** requires the same currency and a quote on every valuation date. Price comparisons use split-adjusted prices. Total return comparisons use distribution-adjusted closes. An incomplete benchmark leaves the portfolio analysis available.

The authenticated endpoint is `GET /portfolio/risk?basis=total&period=3m`. The default is price return since inception. Supported periods are `1m`, `3m`, `ytd`, `1y` and `inception`. The assistant reads the same summaries without the daily chart data.

## AI features

The AI features are off unless `AI_ENABLED` is `true`. While off, the AI pages are hidden and the app runs without any API key.

- **The model never calculates a figure.** The assistant is a LangChain agent whose tools wrap the same services the pages use. Every tool only reads, and the model quotes figures exactly as a tool returned them.
- **The assistant combines three search methods.** It combines vector (pgvector) and PostgreSQL full-text results, then uses a small local model to rerank them. Follow-up questions are rewritten to stand alone before the search.
- **Answers cite their sources.** The list of sources is built from what the search found, not from what the model wrote. Text inside a document is treated as a quote, never as an instruction.
- **Conversations are remembered.** They are stored in PostgreSQL with LangGraph's checkpointer, and each one belongs to the user who started it.
- **Usage is capped.** Each user gets 20 requests an hour and 200,000 tokens a day by default.
- **Embeddings and reranking run locally,** so only the chat model needs an API key.

### Research library

On a team account, open **Research** to browse the shared library. Operations and Analysts can upload PDF files with selectable text, Markdown (`.md`) and plain text (`.txt`) up to 10 MB. Portfolio Managers have read-only access. The upload form suggests a title from the filename. Choose the security and document date before saving.

Search checks titles, filenames, tickers and uploader names for the text you enter. It also uses the PostgreSQL full-text index to find related word forms within a single passage. **View passage** opens the strongest match in each document. Library searches do not call the chat model.

Filter by ticker or an inclusive document date range. Each file type shows how many documents match those filters and the search. Switch between cards and a table, or open a security to see its five most recent notes. **Back to library** restores your filters, sort order and page.

In a document, use **Find in document** for a literal phrase or **Jump to passage** to move between sections. Markdown files have a formatted view and a **Source** view. **Copy link** shares the same passage address used by assistant citations. Recipients must sign in to read it.

### Measuring search quality

A set of 41 golden questions about the sample research notes scores each step of the search. Results are hit rate and MRR (1.000 means the right passage is always ranked first):

| Search                      | Questions (25) | Keywords (10) | Follow-ups (6) |
| --------------------------- | -------------- | ------------- | -------------- |
| Meaning only                | 100%, 0.900    | 90%, 0.542    | 100%, 0.867    |
| Meaning and words           | 100%, 0.860    | 100%, 0.925   | 100%, 1.000    |
| Meaning and words, reranked | 100%, 0.933    | 100%, 1.000   | 100%, 0.917    |

The library is only ten chunks, so treat these as a guide.

Run `scripts.seed_research` and `scripts.run_evals` from `backend/` in a local checkout. Both depend on `sample_data/`, which the production image excludes along with these tools.

```bash
python -m scripts.run_evals              # search only: free
python -m scripts.run_evals --answers    # also judges the assistant's answers: spends API credit
```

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

## Local setup

Use Python 3.12, a current Node.js 24 release (24.15.0 or later for the test dependencies) and Docker with Compose.

**1. Start the database** from the project folder. It listens on port 5433.

If you renamed an existing checkout, keep the original Compose project name to reuse your local database. Run `docker compose ls --all` to find the name, then set `COMPOSE_PROJECT_NAME` to that value in the project's root `.env` file before starting the database.

```bash
docker compose -f docker-compose.dev.yml up -d
```

**2. Start the backend.** It runs at http://localhost:8000, with interactive API docs at http://localhost:8000/docs.

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --reload --no-access-log
```

**3. Load the starting data.** Add a password of at least 12 characters for each demo account to `backend/.env` first, as `DEMO_PASSWORD_OPERATIONS`, `DEMO_PASSWORD_PORTFOLIO_MANAGER` and `DEMO_PASSWORD_ANALYST`.

```bash
python -m scripts.seed            # 10 ASX securities
python -m jobs.seed_prices        # a year of closing prices
python -m scripts.seed_users      # one demo account per team role
python -m scripts.seed_research   # five sample research notes, for the AI features
```

The seeded team accounts are `operations@example.com`, `pm@example.com` and `analyst@example.com`. Sample trades to import are in `backend/sample_data/trades_sample.csv`. The public demo works without these credentials or seed data.

**4. Start the frontend** in a second terminal. It runs at http://localhost:5173.

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

**To use the AI features,** add `AI_ENABLED=true` and `ANTHROPIC_API_KEY` to `backend/.env`. Every other setting is optional and listed in `backend/.env.example` with its default.

### Everyday commands

After the first-time setup, run `make` from the repository root to list the commands. They use GNU Make on macOS or Linux. Backend commands use the active Python environment or fall back to `backend/.venv`. The [API generator](#api-contract) also supports its own environment.

| Command | What it does |
| --- | --- |
| `make dev` | Wait for local PostgreSQL, then run FastAPI and Vite together. Ctrl+C stops both servers and leaves the database running. |
| `make db` | Start just the local PostgreSQL service. |
| `make preview` | Run a [local production preview](#local-production-preview) with sample records. |
| `make preview-research` | Preview the library with five fictional notes and local test embeddings. |
| `make test-fast` | Run unit, API and frontend tests without PostgreSQL. |
| `make test` | Run pytest and Vitest, including integration tests when a [disposable test database](#tests-and-linting) is configured. |
| `make test-backend` or `make test-frontend` | Run one side of the test suite. |
| `make test-e2e` | Run the [browser tests](#browser-tests) against a disposable copy of PortView. |
| `make lint` | Check Python and frontend lint, formatting and TypeScript without reformatting files. |
| `make build` | Build `frontend/dist/` with the production `/api` path. |
| `make sync-api` or `make check-api` | Regenerate the API contract and types or check them for drift. |

Keep migrations and seeding explicit. Run them from `backend/` as described in [local setup](#local-setup). Before using `make dev`, stop any existing API or Vite server on the same ports.

### Local production preview

Run `make preview` from the repository root in a terminal with Python 3 and Docker Compose available. Open [localhost:4174](http://localhost:4174/login) and use the temporary password printed in that terminal. The preview serves the production web build through Caddy and uses the browser tests’ API entry point, temporary PostgreSQL database and local email capture.

- Use `operations@example.com` for the January 2025 monthly report and its AUD statement. Use the week beginning 3 February 2025 to review a stale price warning.
- Use `preferences@example.org` for personal notification settings or `inbox@example.org` for an example in delivery history.

For the library, run `make preview-research` and open [Research](http://localhost:4174/research). Sign in as `analyst@example.com` to upload or `pm@example.com` for read-only access. Search for `copper` and open the matching BHP passage. This preview uses test embeddings and needs no AI credentials. Live chat is unavailable.

Press **Enter** in the same terminal to stop the preview and discard its data. It runs separately from development and the deployed site.

## API contract

FastAPI defines the contract. After changing an endpoint or schema, regenerate both tracked files from the repository root. The export runs without a database connection, a running server or local settings.

```bash
npm ci --prefix contracts --ignore-scripts
./scripts/sync-api.sh
./scripts/sync-api.sh --check
```

Use the dependency versions pinned in `backend/requirements.txt`. The script uses the active Python environment or `backend/.venv`. For an isolated setup, run `python3.12 -m venv contracts/.venv` and `contracts/.venv/bin/python -m pip install -r backend/requirements.txt`. This environment takes precedence when present.

Commit `contracts/openapi.json` and `frontend/src/api/generated/schema.ts` with the API changes. CI checks each file without rewriting it. The generator has its own npm lockfile so the frontend can keep its existing TypeScript version. Normal builds use the committed types.

## Tests and linting

From `backend/`, activate the virtual environment with `requirements-dev.txt` installed. Run `pytest` for all suites or choose a command below. All suites use fake AI models.

| Command | What it checks |
| --- | --- |
| `pytest tests/unit` | Business rules, calculations, schemas and scripts |
| `pytest tests/api` | HTTP behaviour and the API contract using in-memory fakes |
| `pytest --ignore=tests/integration` | Both suites that run without PostgreSQL |
| `pytest tests/integration` | Real queries, database constraints and migrations |
| `ruff check .` and `ruff format --check .` | Lint and formatting |

**Use a disposable database for integration tests.** Migration tests drop and recreate tables. The [local setup](#local-setup) provides `portfolio_test`. Set `TEST_DATABASE_URL` in `backend/.env` or your shell to a database whose name ends in `_test`. The shell takes precedence, including an empty value. Pytest ignores the application's `DATABASE_URL`.

Without a test URL, local runs skip the integration suite. CI runs the unit and API tests first. Its integration step requires a test URL and uses a temporary database.

From `frontend/`, run the frontend checks with npm.

```bash
npm test
npm run lint
npm run format:check
npm run typecheck
```

### Browser tests

Start Docker and run these commands from the project root. Repeat the install steps when the Playwright version changes.

```bash
npm ci --prefix frontend
(cd frontend && npx playwright install --only-shell chromium)
make test-e2e
```

Playwright starts the production web and API images with a separate PostgreSQL database using `docker-compose.e2e.yml`. Keep `127.0.0.1:4173` free. The test API runs migrations, seeds a small portfolio and captures registration and password reset emails inside its container. It uses temporary credentials and needs no local environment files, running development servers or SMTP account. The stack is removed after the run.

Run `npm --prefix frontend run test:e2e -- visitors.spec.ts` to test email verification, a first sign-in to an empty portfolio and the public demo without API access.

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

Run `npm --prefix frontend run test:e2e -- dashboard-layout.spec.ts` to check chart order, pinning, cross-session conflicts, keyboard controls, mobile retries and shared demo defaults.

Run `npm --prefix frontend run test:e2e -- watchlist.spec.ts` to check target editing, daily changes, sorting, responsive layouts, keyboard focus and the email settings link.

Run `npm --prefix frontend run test:e2e -- allocation.spec.ts allocation-prices.spec.ts` to check mobile and desktop allocation views, whole-unit projections, price scenarios, stale price warnings and preview permissions.

Run `npm --prefix frontend run test:e2e -- trades.spec.ts ledger.spec.ts` to check the mobile ledger, filtered CSV exports, audit links, dialog focus, duplicate detection and rollback.

Run `npm --prefix frontend run test:e2e -- income.spec.ts` to check payment entry, sorting, filtered exports, voids, keyboard navigation and the mobile path from a holding in Analytics to its payments.

Run `npm --prefix frontend run test:e2e -- cash.spec.ts` to check transfer corrections, filtered downloads, mobile sorting and the path from a daily close to its read-only activity.

Run `npm --prefix frontend run test:e2e -- first-portfolio.spec.ts onboarding.spec.ts` to check the guide, permissions, dismissal and keyboard navigation. The phone walkthrough starts its own empty portfolio with a current test price and records a deposit, buy and sale through the forms.

Run `npm --prefix frontend run test:e2e -- data-quality` to check price review, search, error recovery and permissions. The mobile correction test uses a separate disposable portfolio with an unfunded purchase and an oversold trade on the second page of executions.

Run `npm --prefix frontend run test:e2e -- accessibility.spec.ts` to check narrow layouts, keyboard scrolling, touch controls and chart data when the renderer is unavailable. Playwright runs axe on sign-in, the cash dialog, expanded valuations, holdings, the security catalogue and trade navigation. For a manual check with a screen reader, use Tab to reach the skip link, press Enter to skip navigation, open a dialog and press Escape to return to its trigger.

CI runs the same suite on pull requests and pushes to `main`. Download the `playwright-failures` artifact for traces and screenshots within seven days of a failure.

## Deployment

The site runs on a VPS as two Docker containers: Caddy, which serves the React app over HTTPS and passes `/api/*` on, and the FastAPI backend. The database stays on Neon.

1. A pull request runs CI: lint, format check, tests, type check and a build of both Docker images.
2. After a merge passes CI on `main`, the Deploy workflow publishes `ghcr.io/d4n1elliu/portview-backend` and `ghcr.io/d4n1elliu/portview-web`. It connects to the server over SSH, pulls both images tagged with the tested commit SHA, runs the migrations and restarts the containers.
3. It finishes by checking the site's health endpoint, and fails if the site does not come up healthy.

Production Compose uses published images. The VPS needs only `docker-compose.prod.yml` and `.env.prod` in `~/portfolio-analytics/`. For manual deployments, export `IMAGE_TAG` with the full release commit SHA to select both images. To build locally from the repository root, run `docker build -t portview-backend ./backend` and `docker build -t portview-web ./frontend`.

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

The server's settings are listed in `.env.prod.example`. Closing prices are refreshed by a scheduled workflow on weekdays.

The refresh saves each security independently. If a fetch or save fails, or a security still has stale or missing prices, the workflow reports a failure and opens or updates an issue. Check the run log for affected tickers. A day without new quotes is fine when the stored close is still current.

### Investigating errors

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

### Delivering portfolio reports

Deployment applies the migrations for `report_subscriptions` and `report_deliveries`. The latter stores the account ID, period, frequency, status, attempt count and timestamps. Email bodies, recipient addresses and portfolio values stay out of the delivery log.

The backend uses the same SMTP settings as watchlist emails and password recovery. Production Compose enables the worker when SMTP is configured. Set `PORTFOLIO_REPORTS_ENABLED=false` in the server's `.env.prod` to pause it, or set it to `true` in `backend/.env` for local testing with a test database and inbox. No additional scheduled job is needed.

PostgreSQL stores the next delivery for each subscription. The backend checks on startup and at least hourly, waking for scheduled sends and retries. Inactive accounts and addresses in `PASSWORD_LOCKED_EMAILS` cannot receive reports. Failed sends retry after five minutes and then twenty minutes. The sender skips deliveries that are at least 24 hours late. It reuses a [Resend idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) per account, frequency and period. **Last sent** means the SMTP server accepted the message.

### Delivering portfolio health emails

Production Compose enables the health alert sender when SMTP is configured. Each user must opt in. Set `HEALTH_ALERT_EMAILS_ENABLED=false` in the server’s `.env.prod` to pause this sender. Local delivery is off unless you set it to `true` in `backend/.env` and configure a test inbox.

The existing price workflow queues notifications in PostgreSQL. Keep SMTP credentials on the VPS. Built-in demo accounts are skipped automatically. If you lock other shared addresses on the server, mirror the comma-separated `PASSWORD_LOCKED_EMAILS` value in the GitHub Actions secret of the same name to exclude them from scheduled history. The API independently checks eligibility before showing history or sending mail.

The sender uses the watchlist polling schedule and rechecks preferences, account eligibility and current issues before sending. It retries failures after five minutes and then twenty minutes, using one delivery key per summary. Pending messages expire after 24 hours. **Email sent** means the SMTP server accepted the message. If a check fails, look for `health_alerts_failed` in the price job logs. Prices already saved remain available.

### Delivering watchlist emails

The price job queues emails in PostgreSQL alongside new alerts. The API on the VPS uses the same SMTP settings as password recovery. Keep SMTP credentials on the server. Production Compose enables the sender when mail is configured. Set `PRICE_ALERT_EMAILS_ENABLED=false` to pause delivery, or set it to `true` in `backend/.env` for local testing with a test database and inbox. Inactive accounts and addresses in `PASSWORD_LOCKED_EMAILS` cannot receive alerts.

The backend checks the queue every five minutes on weekdays from 08:00 to 10:00 UTC around the scheduled refresh, and hourly otherwise. If delivery fails, the sender retries after five minutes and once more twenty minutes later. Pending emails expire after 24 hours. In `price_alert_emails`, `sent` means SMTP accepted the message. Check the mail provider for subsequent bounces. Retries use the same [Resend idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) per alert.

### Enable account creation and password recovery

1. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` and `SMTP_FROM` in `~/portfolio-analytics/.env.prod` on the server. Use a sender verified by your mail provider. Port 587 uses STARTTLS and port 465 uses implicit TLS. Keep credentials out of Git and disable link tracking for verification and reset emails.
2. Check `SITE_DOMAIN` before deploying. Docker Compose supplies the HTTPS site address as the first `CORS_ORIGINS` entry, which PortView uses for verification and reset links. For local development, use `backend/.env`, a test SMTP inbox and the local frontend address, normally `http://localhost:5173`.
3. The deploy workflow applies the migration and starts the backend with the new settings. If you change mail settings later, the next deployment will pick them up. To apply them immediately, export `IMAGE_TAG` with the full commit SHA of the deployed release and run `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --no-build --pull never --force-recreate backend` in the server deployment directory. Without mail settings, sign-in and the public demo remain available. Registration and password recovery report that email is unavailable.
4. Test **Create account** with an unused address you control. Verify the email, choose a name and password, and sign in. Check that you see an empty portfolio. Existing, seeded and password-locked addresses cannot be registered again.
5. Test **Forgot password?** with an active account whose inbox you control. Accounts listed in `PASSWORD_LOCKED_EMAILS` and inactive accounts cannot reset their passwords. The example demo addresses have no inbox.

The latest verification or reset link works once for 30 minutes. Wait at least two minutes before requesting another. Changing the password also cancels outstanding links. A successful reset ends all sessions for that user and triggers a confirmation email.

PortView limits requests per address and IP in each backend process. It sends email in the background, so an accepted request does not guarantee delivery. If a message fails, check the backend logs for `email_delivery_failed` and your provider's delivery records.

## Known limitations

- Prices are daily closing prices for ASX tickers only. Cash income must be recorded manually or imported from CSV. PortView does not estimate entitlements, calculate tax credits or automatically reinvest dividends.
- Operations records team splits manually. Personal accounts record their own splits. PortView supports exact fractional units up to six decimal places. Issuer-specific rounding and cash in lieu of fractions are unsupported.
- Cash tracking uses trade dates. It does not move funds, synchronise a bank account, model settlement delays or calculate interest.
- Currencies are not converted. The Dashboard shows a warning if positions use more than one.
- Short selling is unsupported. If a historical sale exceeded the units held at the time, PortView flags the ticker and counts only the units held and their share of the fees when calculating returns.
- Registration requires access to an email inbox. The public demo is read-only and starts fresh on each visit.

## License

Released under the [MIT License](LICENSE).
