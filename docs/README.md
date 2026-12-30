# PortView user guide

[Back to PortView](../README.md) · [Explore the demo](https://portview.dev/demo)

## Choose how to start

- **Look around.** Open the [read-only demo](https://portview.dev/demo) to explore a fictional portfolio. It runs in your browser and resets on each visit.
- **Build a sample portfolio.** [Create an account](https://portview.dev/create-account), follow the link in your email and choose a display name and password. You’ll start with an empty portfolio. Record an opening deposit in **Cash**, then add a purchase in **Trades**.
- **Try team features locally.** Run the [local preview](development.md#local-production-preview) with temporary accounts and sample data.
- **Check the numbers.** Use the [funded example](development.md#funded-example) in a fresh local portfolio to compare a full year of transactions with a fictional broker statement.

PortView is a personal project built around a fictional fund. It contains no real client data and is unaffiliated with any investment firm. Use sample financial data only.

## Find a task

| I want to… | Where to look |
| --- | --- |
| Manage my account | [Permissions](accounts.md#roles-and-permissions), [sign-in security](accounts.md#two-factor-authentication) and [active sessions](accounts.md#active-sessions) |
| Customise my workspace | [Search](accounts.md#global-search), [saved views](accounts.md#personal-saved-views) and [dashboard](accounts.md#personal-dashboard) |
| Record activity | [Trades](transactions.md#trades), [income](transactions.md#income), [cash](transactions.md#cash) and [CSV exports](transactions.md#cash-and-income-exports) |
| Check my records | [Data quality](portfolio.md#data-quality), [statements](alerts-and-reports.md#portfolio-statements) and [broker reconciliation](alerts-and-reports.md#broker-reconciliation) |
| Understand performance | [Holdings](portfolio.md#reviewing-holdings), [portfolio value](portfolio.md#portfolio-value), [returns](portfolio.md#performance) and [risk](portfolio.md#risk-and-drawdown) |
| Plan changes | [Allocation](portfolio.md#allocation-and-rebalancing) and [price scenarios](portfolio.md#price-scenarios) |
| Stay up to date | [Watchlists](alerts-and-reports.md#personal-watchlists), [notifications](alerts-and-reports.md#notification-centre) and [scheduled reports](alerts-and-reports.md#scheduled-portfolio-reports) |
| Explore team research | [Research library](research.md#research-library) and [AI assistant](research.md) |

## Getting started

Choose **Open setup guide** on the dashboard. The progress ring counts completed checks. The guide opens the first unfinished step and lets you revisit any check. It reads your portfolio and never adds, edits or imports records for you.

1. **Opening cash** checks for deposits in each traded currency and flags earlier cash shortfalls. In **Cash**, compare transfers with your broker statement. Operations can use **Record transfer → Deposit** for a missing deposit or **Import CSV** for several transfers.
2. **Trade history** includes closed positions and flags sales that exceed the units held. Operations can use **Record trade** for a single execution or **Import CSV → Preview trades** to check a file for duplicates before confirming the import.
3. **Market prices** checks open positions for stale or missing closes. See **Holdings → Market data** for affected tickers and dates. The guide reads stored prices. **Refresh checks** does not request new prices from the provider.

Use **Back to setup guide** after each task to recheck the portfolio. Analysts and portfolio managers can review the records and ask Operations for changes. Passing these checks does not guarantee that every transaction matches your statement.

Choose **Dismiss** on the dashboard at any time or **Finish guide** once all checks pass. Personal accounts remember this choice across devices. Demo and password-locked accounts remember it only for the current session. Reopen **Getting started** from **Account** or search for `onboarding`.

## How PortView handles sample data

CSV import previews send files to the server. Broker reconciliation compares files in your browser. You can read the [Privacy Policy](https://portview.dev/privacy), [Terms of Use](https://portview.dev/terms) and [Financial Disclaimer](https://portview.dev/disclaimer) without signing in.

## Known limitations

- Prices are daily closing prices for ASX tickers only. Cash income must be recorded manually or imported from CSV. PortView does not estimate entitlements, calculate tax credits or automatically reinvest dividends.
- Operations records team splits manually. Personal accounts record their own splits. PortView supports exact fractional units up to six decimal places. Issuer-specific rounding and cash in lieu of fractions are unsupported.
- Cash tracking uses trade dates. It does not move funds, synchronise a bank account, model settlement delays or calculate interest.
- Currencies are not converted. The Dashboard shows a warning if positions use more than one.
- Short selling is unsupported. If a historical sale exceeded the units held at the time, PortView flags the ticker and counts only the units held and their share of the fees when calculating returns.
- Registration requires access to an email inbox. The public demo is read-only and starts fresh on each visit.

## For developers

[Architecture](architecture.md) · [Development](development.md) · [Testing](testing.md) · [Deployment](deployment.md)
