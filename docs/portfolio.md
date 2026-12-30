# Holdings and performance

[PortView](../README.md) · [User guide](README.md)

Use **Holdings** to inspect individual investments and **Dashboard** to compare portfolio value, investment returns and risk. For missing transactions, see [trades, income and cash](transactions.md).

## Reviewing holdings

**Holdings** opens as a table on wide screens and as cards below 1280px. Switch between **Table** and **Cards** without losing your filters, selected date or sort order. Expand **Position details** on a card to see additional fields. Use **Filters** on smaller screens to change the sector, asset class, closed positions or **As at** date.

Choose **Columns** to select fields for both layouts. Security stays visible. Hiding the sorted column restores ticker order. Choose **Show all** and **Apply columns** to restore every field.

- The summary shows matching positions separately for each currency. Market value and unrealised P&L are marked partial when only some open positions have prices.
- **Day change** compares the latest close through the selected date with the previous weekday’s close, adjusted for stock splits. Monday uses Friday. A dash means no comparison is available, including stale prices, closed positions and gaps such as market holidays.
- **Weight** measures each position’s share of all priced holdings in its currency, excluding cash. Filtering the list leaves these weights unchanged.

## Security details

Open a ticker to see its latest stored close, day change, position, corporate actions and trade history. Price information remains available even if you have never held the security or have sold all its units.

- Select **1M**, **3M**, **6M**, **1Y** or **All** to review prices through the latest stored close. The change compares the first and last closes shown and excludes cash income. **View chart data** lists the exact dates and prices.
- Closing prices reflect recorded splits. **Show trades** marks buys and sells at the close on the trade date or the nearest earlier close in view. Each marker describes the original quantities and execution prices. Trades before the first close remain in the ledger.
- Filter **Trade history** by side or date, sort it and page through 25 trades at a time. The chart stays independent of those filters. Users with export permission can download all matching trades for that ticker.

## Portfolio value

**How cents reconcile.** Each purchase or sale posts to cash once, including fees, rounded half up to cents. A partial sale releases a proportional share of the posted cost. PortView keeps that share at full precision until reporting and rounds each remaining position’s cost and market value before adding them. For example, one unit bought for $10.004 and valued at $10.006 has a $10.00 posted cost, a $10.01 value and a $0.01 gain.

**Total P&L** equals realised P&L plus unrealised P&L plus cash income across the full ledger. Changing the chart period updates **Investment change** and leaves the dashboard totals unchanged. To compare the two, select **Since inception** and check that the currency and end date match. Average execution cost and the investment performance series keep the original trade precision. Missing prices or oversold positions prevent a complete P&L.

**Portfolio value.** Open **Dashboard → Portfolio value over time**. Choose a currency and period. **Value vs deposits** compares holdings plus cash with cumulative deposits less withdrawals since inception. **Holdings and cash** shows the two balances separately. Open **Valuations by date** to check transfers and closing balances, including dates before the first trade and after the last sale.

**Investment change** equals closing value minus opening value, less deposits and plus withdrawals during the period. For example, opening with $500, withdrawing $50 and closing with $470 gives a $20 gain. The opening value uses the previous day's close or zero at inception. The separate **Holdings value and cost basis** chart and time-weighted returns exclude idle cash.

PortView uses the latest stored close available on each date, adjusted for splits. The chart includes price changes, ledger activity, splits and the period boundaries. Stale prices are marked in the table. A missing close leaves a gap in holdings and total value. A negative daily cash balance or an oversale hides cash and totals from that date until the ledger is corrected. If either boundary is incomplete, investment change is unavailable.

The authenticated, read-only `GET /portfolio/value-history` endpoint accepts `currency` (default `AUD`) and `period` (`1m`, `3m`, `ytd`, `1y` or the default `inception`). It rebuilds the series from active records through today's market date.

## Money-weighted returns

Open **Dashboard → Portfolio value over time → Returns including cash**. Choose a currency and period. Both returns include the same holdings and cash. For example, if $200 of shares gain 6% and $100 stays in cash, the account gains $12 on $300, or 4%. The separate **Performance** chart measures the invested positions.

- **Money-weighted return** uses dated cash flows. Open **Cash flows used for XIRR** to see opening value and deposits as negative amounts, and withdrawals and closing value as positive amounts. PortView combines flows on the same date. Trading costs, dividends and distributions already affect the closing value.
- **Time-weighted return** links returns between net transfers. Each transfer uses the closing balance before adding the net transfer. When the account starts from zero, the first net deposit supplies the starting capital.
- **Dates and annualisation.** The opening value is dated the day before the selected period. A new account starts with its first funding date. A full withdrawal can end the calculation early. The dashboard shows the return over the measured dates and adds annualised rates after 365 days. Weekly and monthly reports show the period’s money-weighted return. See [Microsoft’s XIRR calculation](https://support.microsoft.com/en-us/excel/functions/xirr-function) and [CFA Institute’s short-period example](https://www.gipsstandards.org/standards/gips-standards-for-firms/gips-standards-handbook-for-firms/).
- **Unavailable rates.** Check funding, sales and prices at the period boundaries. Time weighting also requires a current valuation on each net transfer date. XIRR needs net flows of opposite signs on different dates. PortView withholds a result if it cannot verify a unique rate, including cases where modelled withdrawals exceed the balance before a later deposit.

The `returns` field on `GET /portfolio/value-history` includes the two rates, dates, signed cash flows and reasons for missing results. Rates are decimal fractions. The flow list excludes transfer references and user details.

## Performance

On the Dashboard, use **Price return** for trading and price changes alone, or **Total return** to include recorded net dividends and distributions. The selected period applies to the chart, the breakdown and the comparison. The API defaults to price return. Use `GET /portfolio/performance?basis=total` to include income.

- **Price coverage.** A missing first close excludes that position from the valuation. It enters at market value when a close becomes available. Later gaps use the last known close. The history table lists affected tickers by date. Returns, risk and contributions flag gaps in the selected period, including its opening valuation. A period with no priced holdings and missing quotes has no return.
- **Currency.** Holdings history and investment performance require a single trading currency, including closed positions. The API rejects mixed histories with HTTP 422. Use **Portfolio value over time** or **Portfolio statement** to review one currency at a time.
- **Time weighting.** PortView subtracts net purchases from the closing market value, adds any income for that valuation and divides by the previous market value to get the daily growth factor. The first investment uses its purchase cost as the starting value. PortView multiplies daily factors across the period. A split changes units and leaves cash flows unchanged.
- **Payment dates.** Each active receipt counts once at the first valuation on or after payment. Voiding a payment removes it from the calculation. Payments after the last valuation wait for the next one. PortView flags receipts from before portfolio history or without a price for the security at the relevant valuation. While the portfolio is fully sold, later payments use the final sale proceeds plus any intervening income as their base.
- **Contribution.** The difference between total and price return is the income contribution in percentage points, including compounding. Net income shows the cash amount counted during the period. For example, if a $1,000 holding closes at $980 and pays $20 on the same day, price return is −2%, income adds 2 percentage points and total return is 0%.
- **Benchmark.** Price return uses the configured benchmark’s closing prices. Total return uses [Yahoo Finance’s adjusted closes](https://ca.finance.yahoo.com/quote/VAS.AX/history/) for the benchmark (VAS by default). The comparison requires a matching currency and an adjusted close on every portfolio valuation date in the selected period. Benchmark adjustment timing can differ from the portfolio’s net payment dates. Neither view creates trades or reinvests cash.

## Return contributions

Open **Dashboard → Performance → Contributions**. Select a period and either **Price return** or **Total return**, then switch between **Holding** and **Sector**. Each view breaks down the same portfolio return. For example, contributions of +4 and −1 percentage points (pp) explain a +3% portfolio return. A holding’s contribution depends on its size and its performance.

- For each valuation, PortView subtracts the previous value and net trade flows from the closing value of each holding. Trade fees reduce gains. Total return also includes net payments on their matched valuation dates. The income column shows amounts already included.
- PortView divides each gain by the same capital used for the daily portfolio return and scales it by the portfolio growth through the previous valuation in that period. This [base-period adjustment](https://quantdare.com/linking-impact-in-divergence-attribution/) accounts for compounding. Sector totals use current sector classifications and unrounded contributions. Displayed values may differ slightly due to rounding.
- Since inception includes the first valuation. Other periods start after the selected opening close. Positions sold during the period and income paid after a sale can still contribute. The view flags missing and carried-forward closes. Deposits, withdrawals and idle cash are excluded.

The authenticated endpoint `GET /portfolio/contributions?basis=total&period=3m` uses the same periods as performance. The default is price return since inception. It returns fractional contributions and requires a single portfolio currency. The dashboard and read-only assistant tool show contributions in percentage points.

## Risk and drawdown

Open **Dashboard → Performance → Risk & drawdown**. Select a period and choose **Price return** or **Total return**. The period buttons show investment returns. The risk summary and chart use the same time-weighted growth series. Deposits and withdrawals leave the series unchanged.

- **Drawdown** measures how far growth has fallen from its highest level in the selected period. Each period starts with a fresh peak. Since inception also considers the original investment before the first close. When the first close shows a loss, the chart uses that first valuation date for the opening peak. [CFA Institute explains the peak-to-trough measure.](https://blogs.cfainstitute.org/blog/2013/02/12/sculpting-investment-portfolios-maximum-drawdown-and-optimal-portfolio-strategy/)
- **Recovery** occurs at the first valuation back at or above the peak. For example, a fall from 100 to 80 followed by a rise to 90 gives a maximum drawdown of −20% and a current drawdown of −10%. Recovery time runs from the trough to recovery. Total duration runs from the peak to recovery or the latest valuation for an ongoing decline. All durations use calendar days.
- **Annualised volatility** uses the sample standard deviation of consecutive close-to-close returns multiplied by √252. See [Volatility Metrics for Mutual Funds](https://www.dol.gov/sites/dolgov/files/ebsa/researchers/analysis/retirement/volatility-metrics-for-mutual-funds.pdf#page=7). Drawdown needs two valuations. Volatility needs at least two returns from positive starting values. PortView withholds volatility if any gap exceeds seven calendar days or the average gap exceeds two. Short histories, carried-forward prices and flat periods after a sale can affect estimates.
- **Benchmark risk** requires the same currency and a quote on every valuation date. Price comparisons use split-adjusted prices. Total return comparisons use distribution-adjusted closes. An incomplete benchmark leaves the portfolio analysis available.

The authenticated endpoint is `GET /portfolio/risk?basis=total&period=3m`. The default is price return since inception. Supported periods are `1m`, `3m`, `ytd`, `1y` and `inception`. The assistant reads the same summaries without the daily chart data.

## Allocation and rebalancing

Open **Allocation** and choose a currency. The summary shows the value of your holdings and cash. Switch **Portfolio mix** between **Current**, **Target** and **Projected** to compare the latest valuation with the plan and the result of simulated trades. Select a chart segment or its legend entry to follow it across views. With more than four securities, the chart groups smaller positions under **Other** and always shows cash separately.

In **Portfolio weights**, search by ticker or sector, filter by drift, concentration or price issues, and sort the table or cards. The bars show current weights and the markers show targets. Filters change the list only. The chart, simulations and price scenarios always use the full portfolio for the selected currency.

Choose **Preview targets** or **Edit targets**. The first preview starts from current weights where available. Add securities in the same currency and enter percentages. A zero target models a full exit. The cash target updates as you type. **Use current weights** resets security weights while keeping your alert limits. Choose **Preview rebalance** to review trades and remaining cash before saving or discarding the draft.

- **Weights** include cash and open holdings in the selected currency. PortView makes no currency conversions. A position at 35% with a 30% target has +5 percentage points of drift. By default, alerts flag absolute drift of at least 5 percentage points and individual securities above 25%. Both limits are editable and control highlighting and dashboard alerts.
- **Simulation** values sales first, then uses available cash above the cash target to fund the largest shortfalls first. Trades round down to whole units except for full exits. Rounding can leave cash above or below target. Estimates use split-adjusted closing prices and exclude fees, tax and price changes. PortView never places orders, creates trades or moves cash from this page.
- **Data checks** pause simulations for missing or stale prices on holdings or target securities, oversold positions, incomplete funding or a zero portfolio value. Review the affected prices, trades or cash history. Record the actual opening deposit on **Cash** if funding is missing.
- **Saving** updates targets and alert limits for that currency in your portfolio. Every signed-in user can preview. Personal accounts save their own targets. Operations and Portfolio Managers can save team targets. **Trades → Audit history** shows each revision. If someone saves a change first, reload the latest plan before editing again. The assistant can read current weights, saved targets, warnings and drift. Its allocation tool omits names, drafts and simulated trades.

The authenticated API provides `GET /allocation?currency=AUD`, `POST /allocation/preview` and `POST /allocation`. Submit the current plan revision with each preview or save. Percentages and percentage points use a 0–100 scale.

## Price scenarios

Open **Allocation → Price scenarios** and choose a currency. The example starts with a 10% fall in all holding prices. Pick a preset or enter a change between −100% and +100% with up to two decimal places. Use **Add a sector or holding** to set a different change for part of the portfolio. A holding’s change takes priority over its sector, and a sector’s change takes priority over the market. **Reset scenario** clears the exceptions and sets the market change to zero.

With saved targets or an unsaved preview, PortView shows both portfolios under the same assumptions. Use **Preview targets** or **Edit targets** to compare another allocation. The rebalance happens first at stored closing prices, using the simulated trades and remaining cash. Each price change then applies to the value of that holding. Cash stays fixed. Each holding’s gain or loss rounds to cents before summing. The comparison shows the difference in money and percentage points relative to the same starting value.

For example, a portfolio with $800 invested and $200 in cash would be worth $920 after a 10% price fall. With $900 invested and $100 in cash after rebalancing, the same fall would leave $910. The difference is −$10, or −1 percentage point.

Scenarios use one currency and require current prices, a positive portfolio value and complete funding. They exclude new income, fees and taxes. Changes stay in the browser until you refresh, switch currency or leave Allocation. Saving targets never saves the price assumptions. No trades or cash transfers are recorded.

## Closing prices

On weekdays, a scheduled job saves closing prices from Yahoo Finance. PortView reads the saved prices, so the pages keep working if Yahoo is unavailable.

**Price coverage.** A close is stale after more than three weekdays, measured against the market date or the selected historical date. Weekends are excluded and weekday public holidays count. Stale closes remain in valuations. Missing prices leave market value, unrealised results and allocation partial. Total P&L stays unavailable until every open position has a price. Closed positions retain realised P&L and do not count towards coverage.

## Data quality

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

## Security catalogue

Open **Security catalogue** from Trades, Holdings or Watchlist. Search by ticker (with or without `.AX`), name, sector or asset class. Use the sector and asset class filters to narrow the list. The coverage counts follow those filters and the search across all pages. Archived listings are counted separately and excluded from the current price percentage.

Select a coverage count to filter by status. Choose **View → Missing or stale prices** to review both kinds of price gaps together. **Latest close** uses the same split adjustments as the price history. A price more than three weekdays old is **Stale**. A dash means there is no stored value for that field. **Refresh** reloads stored data without contacting the price provider.

Use a table heading or **Sort by** in Cards to order all results before paging through 25 at a time. On a phone, open **Filters and sort** to change the order or filters. Open a ticker for its price history, then choose **Back to catalogue** to return to the same filters, layout and page.

1. As Operations, select **Add security**. Verify the ASX listing and AUD currency before saving. Enter the ticker with or without `.AX`, the security name, sector and asset class. PortView checks format and duplicates. It does not verify listings live.
2. Select **Record trade** or **Manage on watchlist** to open the corresponding form with this ticker selected. The next scheduled weekday refresh requests prices. Until a close arrives, the catalogue shows **Missing**. Check the refresh log if this persists.
3. Use **Edit** to correct the name, sector or asset class across current and historical views. Ticker and currency stay fixed. Changes require a reason and appear in **Trades → Audit history**.

**Archive** removes an unused ticker from selection and future price refreshes. The benchmark, current allocation targets and securities linked to trades, income, corporate actions, research, watchlists or alert history are protected. Use **Archived → Restore** to resume tracking with the same ID and price history. If another operator changes a row first, close the editor and refresh before retrying.
