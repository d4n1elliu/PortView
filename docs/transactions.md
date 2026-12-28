# Trades, income and cash

[PortView](../README.md) · [User guide](README.md)

Start with the deposits that funded your purchases. Record trades in date order, then add dividends and distributions. You can use the [setup guide](README.md#getting-started) to check for gaps.

Personal accounts manage their own records. For a shared portfolio, Operations makes changes. See [roles and permissions](accounts.md#roles-and-permissions).

## Trades

**Positions come from the ledger.** PortView replays trades and active splits using weighted average cost and decimal arithmetic. It keeps the original trade quantities, prices and fees intact.

**Trade ledger.** Open **Trades → Ledger** and filter by ticker, side or an inclusive date range. The summary covers all matching active trades, including other pages. It shows the first and last trade dates, the number of securities and the split between buys and sells. Trade value is quantity multiplied by execution price, rounded to cents for each trade. Purchases, sales and fees appear separately for each currency.

Choose **Table** to sort by a column heading or **Cards** to use the sort menu. On phones, expand **Trade values** for the currency breakdown and **Filters and sort** for the controls. Switching to **Import history**, **Corporate actions** or **Audit history** keeps the ledger filters and sort order.

The authenticated `GET /trades` response includes `gross` on each trade and an `activity` summary grouped by currency. Use `sort=gross` to order the ledger or CSV export by trade value before fees. Sorting compares the recorded amounts without currency conversion. The CSV columns stay the same.

### Record and import trades

**Manual entry.** Under **Trades → Record trade**, Operations can search the catalogue and enter a completed buy or sell. Enter the execution date, quantity, unit price and total brokerage fees. Check the trade value and signed cash change in the security’s currency before selecting **Save trade**. Confirm a match only for a separate execution. PortView rechecks the preview on save and never sends orders to a broker.

**Sales are checked in trade date order.** On the same date, saved trades come first, followed by new entries in submission or CSV row order. A sale must have enough units after splits and leave enough for later sales. A rejected sale blocks the entire CSV import or individual entry.

**Import review.** In **Trades → Import CSV**, choose a file and select **Preview trades**. The preview checks the trade date, ticker, side, quantity, unit price and fees against existing trades and earlier rows. Matches are skipped by default. Select a match only for a separate execution, then choose **Update preview**. Review the totals and confirm. PortView rechecks the selected trades and saves them together. If the ledger changed, preview again. A file already linked to an active import cannot be imported twice.

### Corrections and audit history

**Corrections, voids and rollbacks.** Operations can select **Correct** or **Void** on any active trade and enter a reason. Voided trades leave active calculations and exports. Their details remain in audit history and imported rows are marked **Voided** in the batch review. Select a filename in **Import history** to roll back the remaining active rows with a reason. Only a full rollback releases the file for reimport. PortView rejects changes that create or increase a shortfall in units or leave a payment without a preceding purchase.

**Audit history.** Open **Trades → Audit history** to see the actor, timestamp, reason where required and details for manual entries, imports, corrections, rollbacks, payments, transfers, voids, splits, reversals and allocation targets recorded since this feature was installed. Earlier imports retain their original batch history. All signed-in users can read the audit history. Only Operations can change trades, payments, transfers or corporate actions.

### Stock splits and consolidations

**Stock splits and consolidations.** In **Trades → Corporate actions**, Operations can select **Record split**, enter the effective date and the issuer’s ratio, then preview the position before and after the change. A 2-for-1 split turns 100 units at an average cost of $40 into 200 at $20. A 1-for-5 consolidation turns 100 units into 20. Total cost, realised profit and cash flow stay unchanged. Splits apply before trades on the effective date. Import trades in the units used at execution.

**Historical prices.** New Yahoo closes carry the date through which they reflect splits. For older rows without that information, check the price source before confirming. Choose **Original prices** for closes in the old units, **Already adjusted for this split** for closes in the new units, or **Adjusted from a date** for a mix where the later rows were adjusted. Enter the first adjusted closing date in that last case. PortView uses the units held on each valuation date and shows charts and benchmark prices in current units.

**Reversals.** Only one active split is allowed per ticker and date. To correct a split, reverse it with a reason and record the replacement. PortView rechecks the ledger on confirmation and reversal. It blocks changes that leave a later sale short or require rounding units beyond six decimal places.

## Income

**Cash income.** On Income, enter the net amount received for the whole position in the security's currency. The payment date may fall after a sale. To correct a receipt, void it with a reason and enter the replacement. Total P&L includes realised trading profit, unrealised profit and recorded income. Market value and cost basis exclude cash income. Historical holdings include payments through the selected date.

**Payment history.** In **Income → Payments**, filter by ticker, calendar year, income type or currency. The summary covers all matching active payments across every page. It shows the payment dates, number of securities and the split between dividends and distributions for each currency. Sort the table by date, ticker, type or net cash. In the phone layout, open **Filters and sort** above the cards. Net cash sorts by the recorded amount without currency conversion.

`GET /income` accepts `ticker`, `year`, `kind` and `currency`. Set `sort` to `paid_on` (default), `ticker`, `kind` or `amount`, with `order=asc` or `order=desc` (default). The summary fields `securities`, `first_date`, `last_date` and `totals` use the same filters as the rows.

### Import income

**Income imports.** In **Income → Import CSV**, Operations can download the [income template](../frontend/public/income-payments-template.csv). Add one row per payment. PortView credits cash automatically, so leave these payments out of deposit files.

```csv
ticker,paid_on,kind,amount,currency
BHP,2025-03-05,dividend,12.30,AUD
VAS,2025-04-15,distribution,36.50,AUD
```

Save the file as UTF-8. Enter the date you received each payment as `YYYY-MM-DD`. Future dates are rejected. Each ticker needs a recorded purchase on or before its payment date. Use `dividend` or `distribution` and a positive net amount with up to two decimal places. Leave `currency` blank or omit the column to use the security's currency. A different currency fails validation. The default limits are 1 MiB and 5,000 data rows.

Select **Preview payments** to review new amounts by currency. PortView skips matches against active payments and earlier rows using ticker, payment date, type and amount. **Show duplicates only** filters the preview. **Confirm import** saves all new rows together. Fix any row errors first. Changes to the file or relevant payment history require another preview.

In **Income → Import history**, select a file to inspect its saved rows. Operations can enter a reason and select **Confirm rollback** to void the remaining active payments. PortView preserves the audit trail and blocks individual voids and rollbacks that would create a new end-of-day cash shortfall. To import the same file again, roll it back first. The duplicate check also recognises renamed files.

### Analyse income

**Income analytics.** Open **Income → Analytics** and choose a ticker, calendar year and, when available, currency. In **Compare years**, the current year runs through today in the market time zone and uses the same dates last year for comparison. Earlier years compare January through December. If the prior period has no receipts, PortView shows only the cash change.

Choose **Payment type** to see monthly dividends and distributions stacked together, or open **Monthly figures** for exact amounts. Analytics always includes both payment types. Select **Sector** to group income by the security’s current sector. In **Holding**, choose **View payments** to open the receipts for that ticker and year.

**Yield on cost.** For each holding that paid income in the selected period, PortView divides net receipts over the 12 months ending on the report date by the remaining purchase cost, including buy fees. For example, $45 received on a holding that cost $1,000 gives 4.50%. Splits preserve cost. Whole-position payments can arrive after a sale, so PortView keeps them in income but withholds the yield for closed positions, incomplete trade histories and holdings bought or sold during those 12 months. Only recorded, active payments count. Missing receipts can understate the result.

## Cash

**Cash balances.** On **Cash**, Operations can select **Record transfer** to enter a deposit or withdrawal from a statement. Start with the actual opening deposit on or before the first purchase and enter subsequent transfers in date order. PortView starts from zero in each currency and never infers funding from imported trades. Choose AUD or a currency used by the portfolio. Provide distinct references for separate transfers with identical dates, amounts and directions. All signed-in users can read references, so omit sensitive details.

**Cash activity.** In **Cash → Activity**, each currency has its own total and breakdown of deposits, withdrawals, net trades and income. Filter by currency, activity type and inclusive dates. On phones, open **Filters** above the summary. Choose **Transfers only** under **Activity type** to hide trades and income. The totals and each entry’s running balance still include earlier and hidden activity. Choose **As of** for a read-only snapshot and **Show current cash** to clear both dates.

Sort the table or cards by date, type, reference, signed amount or balance after the entry. Sorting covers all pages and keeps each balance attached to its original entry. Amounts sort without currency conversion.

### Balance history

**Balance history.** Select **View AUD history** on the AUD summary, or open **Cash → Balance history** and choose a currency. Set a start date or select **30D**, **90D**, **YTD** or **All**. Each range ends on the selected **As of** date or today. Opening cash is the balance immediately before the start date. Cash in and cash out include all activity during the period, regardless of the activity type filter.

Open **View chart data** to see daily changes, closing amounts and entry counts in a table or a list on phones. Choose **View activity** to inspect a single day. **Back to balance history** restores the date range, currency and selected row. Changing the date range keeps the displayed currency. Use **Clear filters** to restore the default currency and dates.

The line holds the previous close between activity dates. A boundary marked **Carried forward** has no entries. A shortfall or oversale changes the label to **net movement** until the history is corrected.

`GET /cash` and `GET /cash/history` accept `currency`, `date_from` and `as_of`. The history endpoint returns one currency and defaults to AUD when it has activity, otherwise the first active currency alphabetically. With no activity it returns an empty series. The activity endpoint also supports `kind`, `transfers_only`, `sort` and `order`.

### Import transfers

**Cash imports.** In **Cash → Import CSV**, Operations can download the [CSV template](../frontend/public/cash-transfers-template.csv). Include only external deposits and withdrawals. Trades, fees and income already appear in cash activity.

```csv
effective_date,kind,currency,amount,reference
2026-01-02,deposit,AUD,1250.00,Opening deposit
2026-01-20,withdrawal,AUD,75.35,Transfer 42
```

Use UTF-8, dates through today, a currency listed in the dialog and positive amounts with up to two decimal places. The optional `reference` accepts up to 100 characters. The default limits are 1 MiB and 5,000 data rows.

Select **Preview transfers** to see each currency's starting and projected balance. PortView skips rows that match an active transfer or an earlier row on date, type, currency, amount and trimmed, case-sensitive reference. **Show duplicates only** filters the review list. **Confirm import** saves all new rows together. Fix any errors first. A change to the file or relevant cash history requires a fresh preview.

In **Cash → Import history**, select a filename to review its saved rows. Operations can enter a reason and choose **Confirm rollback** to void all remaining active transfers together. PortView checks for later shortfalls, keeps the audit history and releases the file for reimport only after rollback. Renaming the file alone does not bypass the duplicate check.

### Running balances and corrections

**Running balances.** Each day starts with deposits, followed by trades in execution order, net income on the payment date and withdrawals. Purchases include fees and sale proceeds are net of fees. Each trade’s cash movement rounds to cents once. Splits do not move cash. The assistant can read totals by currency and date without transfer references or operator names.

**Corrections.** Void a transfer with a reason and record its replacement. If reducing a deposit would leave a shortfall, record the correct funding first. PortView rejects withdrawals and deposit voids that would leave a negative closing balance on the effective date or any later day. Trade imports, corrections, rollbacks and income changes update cash automatically. A negative daily close or oversold position prompts a review. Cash shows net movement until the history is corrected.

## Cash and income exports

**Cash and income exports.** Operations and Portfolio Managers can open **Cash** or **Income**, select **Export CSV**, check the inclusive dates and currency, then select **Download CSV**. Changing the export filters leaves the page filters unchanged. Both downloads include active entries from every page, oldest first. Voided entries, rolled-back rows and operator names are excluded. If nothing matches, adjust the filters in the dialog.

- **Cash** downloads deposits and withdrawals with their references. The dialog starts with the selected currency and dates. Filtering for deposits or withdrawals also sets **Transfer type**. The amount is positive for both, and `kind` identifies the direction. The **As of** date caps historical exports. Trades, fees and income stay out of this file to avoid double-counting.
- **Income** downloads net dividends and distributions in each security's currency. The dialog starts with the selected ticker, year, payment type and currency. In **Analytics**, it starts with both payment types for the displayed currency and period, excluding the prior-year comparison.

Both files use the columns from the UTF-8 import templates. PortView follows [OWASP’s CSV guidance for Excel](https://owasp.org/www-community/attacks/CSV_Injection) by prefixing formula-like references with a tab inside the quoted field. Import preview trims this tab. When reimporting a large export, split it into files within the import limits (1 MiB and 5,000 data rows by default), each with the same header. Duplicate checks still apply.

The API accepts optional `date_from`, `date_to` and `currency` filters on `GET /cash/export` and `GET /income/export`. Cash accepts `kind` (`deposit` or `withdrawal`). Income accepts `ticker` and `kind` (`dividend` or `distribution`). Both return a CSV attachment or HTTP 204 when no entries match.
