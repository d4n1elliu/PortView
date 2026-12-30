# Alerts, reports and statements

[PortView](../README.md) · [User guide](README.md)

Use the watchlist to follow individual shares, portfolio health to check for issues, and reports to review a week or month. For a comparison with a broker statement, go to [broker reconciliation](#broker-reconciliation).

## Personal watchlists

All roles can use **Watchlist → Add security** to follow a ticker from the catalogue. Choose **At or above** or **At or below** to set a price in the security’s currency. Choose **Watch without a target** to clear it. Only the signed-in user can see or change their list. Watchlist changes leave trades, holdings and allocation targets untouched.

Select a summary count to filter the list, then search by ticker or name. **Needs attention** includes stale or missing prices and targets that need a split review. A security without a target can also need a price check. Switch between **Table** and **Cards** to keep the same search, filter and order.

**Day change** compares the latest close with the previous weekday’s close, both adjusted for splits. A dash means the latest price is missing or stale, or there is no comparable pair of closes. **Nearest target** sorts pending targets by the size of the percentage move needed in either direction. A shorter bar means a smaller move. The scale uses the largest pending move across your watchlist even while filtering. Securities without a comparable value sort last in either direction.

PortView checks the latest stored daily close when you open or refresh the watchlist or dashboard. A target remains marked as reached while the close meets the condition, including equality. Stale or missing prices pause the check. After a split or consolidation is recorded or reversed, review the price per unit and save the target again.

## Price alert history

Open **Watchlist → Alert history** or select the unread count on Watchlist or Dashboard. Alerts are grouped by closing date. Search for part of a ticker across all pages and choose **All alerts** or **Unread**. Each alert keeps its original close, currency and target, even if you later edit or remove the target. Opening the page leaves alerts unread. **Mark page as read** affects only unread alerts visible on that page.

`GET /watchlist/alerts` accepts `ticker`, `unread_only`, `limit` and `offset`. The ticker search ignores case and matches literal fragments. The unread count is scoped to that search.

The weekday price job checks new closes in date order, including while you’re signed out. Saving a target that is already met doesn’t create an alert. Once a target is reached, a close must move outside the condition before it can trigger again. A retry skips previously checked dates, and corrections to those dates don’t rewrite alerts. Only closes that are still current at refresh time are eligible.

## Watchlist emails

Select **Price alert emails** on Watchlist to open the setting in Account. Delivery is off by default. PortView sends the ticker, closing price, target and date to your account address. Opening an email leaves your unread count unchanged. Turning email off cancels pending deliveries. Turning it back on starts with the next new alert.

The sender skips stale, missing or corrected closes, changed or removed targets, and targets awaiting split review. Your in-app history stays available even if delivery fails.

## Portfolio health and alerts

Open **Dashboard → Portfolio health**. Choose a severity to filter the list, or use **View alerts** to see everything. After correcting a record or updating prices, select **Refresh dashboard** to rerun the live checks. This leaves saved history and email delivery unchanged.

| Severity | What triggers an alert |
| --- | --- |
| Critical | A missing close for an open position, sales beyond the units held, or a negative end-of-day cash balance, including a historical shortfall. |
| Warning | A stale close, a holding above its concentration limit, or a current drawdown at or above your limit. |
| Review | An allocation at least the saved number of percentage points away from target, including cash and target holdings with zero units. |

Checks run when you load or refresh the dashboard. The authenticated `GET /portfolio/health` endpoint reads the ledger and market data. It reports unavailable checks separately and keeps currencies separate. Allocation checks require current prices for open positions, reliable cash and trade history, and a positive portfolio value. Drift uses saved targets only.

Choose **View alerts** or **View checks** to change your drawdown limit (default 10%, range 0.01–100%). The limit follows your personal account across devices. If you previously set a browser-only limit, set it again once. PortView cannot tell which account saved the old value. Demo and password-locked accounts can try a temporary limit on the dashboard.

**View drawdown** opens total return since inception. Drawdown checks need an open position, a single trading currency, current prices, no overselling and at least two valuations. The latest valuation must include the most recent trade. If an earlier valuation excluded a holding, the check names the affected ticker and pauses until a historical close covers that date. A new quote can clear a current price alert while the historical gap remains.

## Personal health alert history and emails

Open **Health alert history** from the dashboard or Account. Alerts are grouped by opening date. Combine **Active** or **Resolved** with an issue type to narrow the history. Each price refresh records new issues, updates ongoing ones and marks cleared issues as resolved, even when you are signed out. **Awaiting data** means a previously active issue could not be checked. It stays active until a later check can confirm the outcome. A resolved issue that returns opens a new alert.

In **Account → Portfolio health alerts**, select the issues you want emailed to your account address and choose **Save alert settings**. All seven categories start off. You receive one summary for new matching issues per refresh. Subscribing does not resend open alerts. Clear the selections and save to stop delivery and cancel pending emails. Your history remains available.

The authenticated `GET` and `PATCH /portfolio/health/preferences` endpoints read and update your settings. `GET /portfolio/health/alerts` supports `status=active`, `status=resolved`, `kind`, `limit` and `offset`. Omit the status to see all alerts of the selected kind. Shared demo and password-locked accounts have live checks only.

## Notification centre

Open the bell in the signed-in header to preview the five latest notifications from the categories you’ve enabled. Choose **View all notifications** to visit `/notifications`. The inbox groups events by local calendar day. Older price alerts without a timestamp keep their recorded closing date. Opening the preview or following a link leaves the read status unchanged.

Combine a category and **Unread only** with **All dates**, **7 days** or **30 days**. Both shorter periods include today. On small screens, open **Filters** to change the selection. **Clear filters** restores the full history on the first page. The links between the inbox, price alerts and health alerts let you review the underlying records.

Open **Bell → Preferences** or **Account → Notification preferences** to customise the bell across your devices. Personal accounts can pause **Portfolio health**, **Watchlist** and **Reports** individually for 1, 8 or 24 hours. To silence a category indefinitely, select **Mute until resumed**. Choose **Save preferences** to apply your changes. Account security stays on. Shared demo accounts and accounts with locked passwords use the default settings.

The badge counts unread items in enabled categories. Paused and muted items stay in the full inbox and keep their read status. When a pause expires, any items still unread count towards the badge again on the next refresh. To resume early, choose **Show in bell** for one category or **Show all in bell** for all categories, then save. Expand **Email preferences** to manage the same alert settings and report schedules available in **Account**. Changing the bell leaves email delivery unchanged.

Use **Mark as read** or **Mark as unread** on individual items. **Mark all as read** covers all pages matching the selected category and date range, up to the time the inbox was loaded. Newer notifications stay unread. The bell and open inbox refresh once a minute while the tab is visible and when you return to it. **Refresh** checks immediately.

Watchlist and the inbox share the same price alert read status. Reading a health alert leaves its active or resolved status intact. Scheduled reports appear once delivery has finished or been skipped. For pending retries, open the report delivery history. Personal accounts also see failed sign-ins, new browsers, recovery code use and account changes from the last 90 days. Routine sign-ins and sign-outs stay in **Account → Security activity**. The inbox works independently of email preferences.

The signed-in API provides `GET /notifications/unread` for the full `unread` count, `bell_unread` and `muted_categories`. The full list at `GET /notifications` accepts `category` (`health`, `watchlist`, `reports` or `security`), `since`, `unread_only`, `limit` and `offset`. Send `since` as an inclusive timestamp with its time zone offset. For date-only crossings, the calendar date of `since` is inclusive. Add `bell_only=true` to exclude muted categories before pagination.

Use `PATCH /notifications/{notification_id}` with a boolean `is_read` for one item. For `POST /notifications/read-all`, send the page's `as_of` timestamp as `through` and include the same `category` and `since` filters used to load the inbox.

`GET /notifications/preferences` returns `can_manage` and active mutes. A null `muted_until` means the category stays muted until resumed. Send only changed categories to `PATCH /notifications/preferences`, for example `{"changes":{"health":"pause_8h","reports":"mute"}}`. Supported actions are `resume`, `pause_1h`, `pause_8h`, `pause_24h` and `mute`. The server calculates expiry from the time of the update.

## Portfolio report centre

Open **Dashboard → Reports** or **Account → Portfolio reports → Preview and history**. Choose **Weekly** or **Monthly** to see the latest completed period. Step through earlier periods or pick any date within one and select **Go**. **Print / Save PDF** uses the displayed figures across all currencies. Previews work without email settings or a subscription and never send mail.

Each currency has its own statement link. For example, **View AUD statement** opens the same period in Australian dollars. Use **Statement** in the report navigation for the default period, or **Email preferences** to open your report schedules.

**Delivery history** (**History** on phones) shows only your scheduled emails, including the outcome, number of attempts and next retry when applicable. **Sent** means the mail server accepted the message. History starts when this version is deployed and remains available if you disable a schedule. **View period** and links in emails rebuild the report from current records, so later corrections can change the figures.

## Scheduled portfolio reports

Open **Account → Portfolio reports** to enable either or both schedules. Each starts off and sends only to your account address. Your first report covers the week or month in which you subscribe. The schedule follows `MARKET_TIMEZONE` (Australia/Sydney by default), including daylight saving changes.

| Report | Period covered | Scheduled delivery |
| --- | --- | --- |
| Weekly | Monday through Sunday | The following Monday at 8 am |
| Monthly | First through last day of the calendar month | The first day of the next month at 8 am |

Each currency has its own summary. Closing value includes cash. Rankings use statement profit and loss for the period, including fees and net dividends and distributions. Time-weighted returns exclude idle cash. The adjusted benchmark needs a close for every valuation date. Drawdowns use peaks within the report period. Allocation checks use the plan saved at period end, or a 25% concentration limit without a plan.

The report flags missing or stale prices and gaps in funding or trades. It omits unsupported figures. PortView skips reports when the portfolio has no ledger history. Turning a schedule off cancels its pending retries and leaves your other subscriptions unchanged.

## Portfolio statements

Open **Dashboard → Statement**. The default covers the current month to date in AUD. On small screens, expand **Period & currency**. Choose a preset or enter an inclusive date range, select a currency and choose **Apply filters**. All signed-in users can use **Print / Save PDF**. Operations and Portfolio Managers can also select **Export positions CSV** when the statement has positions.

- **Reconciliation.** Opening value uses holdings and cash at the close before the first day. Add deposits, subtract withdrawals and add period P&L to reach closing value. Period P&L includes trade fees and net income paid during the period, even after a sale. Positions include full exits and trades opened and closed within the period.
- **Data quality.** Stale prices remain visible with their dates. A missing price, an oversold position or incomplete funding leaves affected figures blank in the CSV and marked with a dash on screen. Check the warnings before using the totals.
- **Position search.** Filter the table by ticker or company. The totals, PDF and CSV include every position in the selected statement. You can bookmark a period and currency or return to a previous selection with the browser’s Back button.
- **Exports.** The PDF uses the displayed statement. The CSV contains position details, prices, dates and data quality flags. It omits user details and transfer references. If the report changes before export, refresh the statement and review it again.

The authenticated API accepts `date_from`, `date_to` and `currency` on `GET /portfolio/statement`. Supply the same filters and the returned `version` on `GET /portfolio/statement/positions.csv`. Both endpoints are read-only.

## Broker reconciliation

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
