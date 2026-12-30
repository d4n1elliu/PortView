# Accounts and preferences

[PortView](../README.md) · [User guide](README.md)

## Roles and permissions

Self-service registration always creates a Personal account. Personal accounts manage their own cash, trades, income, corporate actions, imports, targets and audit history. The other three roles continue to share the original portfolio. Only team accounts can open research or the assistant. All portfolios use the same security catalogue and closing prices.

| Role              | View portfolio | Export trades, positions, broker differences, cash and income | Manage trades and catalogue | Upload research | Save allocation targets |
| ----------------- | -------------- | ------------------------------------------------------------ | --------------------------- | --------------- | ----------------------- |
| Operations        | Yes            | Yes                                                          | Yes                         | Yes             | Yes                     |
| Portfolio Manager | Yes            | Yes                                                          | No                          | No              | Yes                     |
| Analyst           | Yes            | No                                                           | No                          | Yes             | No                      |
| Personal          | Own            | Yes                                                          | Own trades only             | No              | Own                     |

## Account and preferences

Open your name in the header or under **Menu** on a smaller screen. The Account shortcuts take you to **Sign-in & sessions**, **Password**, **Email alerts** and **Report schedules**. Expand **Your permissions** to check which changes your role allows. Choose **Notification preferences** to adjust the bell independently of email.

## Two-factor authentication

Passkeys are optional. Open **Account → Two-factor authentication → Set up a passkey** on a personal account. Name the device, confirm your password and follow the browser prompt. Save all eight recovery codes somewhere you can access if you lose your device. PortView shows them once and stores only their hashes. The shared demo accounts and accounts in `PASSWORD_LOCKED_EMAILS` cannot manage passkeys.

On your next sign-in, enter your password and select **Verify passkey**. If your device is unavailable, choose **Use a recovery code**. Save the replacement code PortView gives you after sign-in. The code you just used no longer works.

- **Add a backup device** while you have your current passkey. To add another passkey or remove one, confirm your password and verify an existing passkey.
- **Lost your only device?** After signing in with a code, use your password and another code to turn off two-factor authentication in Account. Set up a new passkey and save the new codes. A password reset keeps two-factor authentication enabled. Without a passkey or a recovery code there is no self-service way back in.
- **Lost your list of codes?** Select **Replace recovery codes**. Confirm your password and verify a passkey or a remaining code. The new list replaces every previous code.

Changes to passkeys or recovery codes in Account end your other sessions. If SMTP is configured, PortView emails you about these changes and any sign-in using a recovery code. These emails never include recovery codes.

## Active sessions

Open **Account → Active sessions** to see your current session and other valid sign-ins, newest first. Select **Refresh** to check for changes. Each row shows the sign-in and expiry times in your local time zone. A session stays on the list until it ends or expires, even if you close that browser.

Choose **Sign out** beside a session to end it. If you have several other sessions, you can choose **Sign out all other sessions**. Both actions ask for confirmation and keep this session active. The signed-out browser must sign in again on its next protected request. Accounts in `PASSWORD_LOCKED_EMAILS` can only see their current session.

Browser and operating system labels are estimates based on the sign-in request. The session table stores the short label without the raw browser header or IP address. The API uses a separate reference for each other session and never returns the session cookie or its internal ID in the list.

## Security activity

Open **Account → Security activity** on a personal account. Events appear newest first in your local time zone. Filter by successful or failed sign-ins, password changes and resets, passkey changes, recovery codes or sessions. **Refresh** returns to the latest matching events. When you end other sessions, the history shows how many ended and which browser requested the change.

**New browser** means PortView did not recognise the browser cookie for this account. Expect this on your first sign-in after deployment. Clearing cookies, private browsing, changing accounts or going 90 days without signing in can also trigger it. A password change or reset clears recognition across your browsers.

With SMTP configured, a successful sign-in from an unfamiliar browser sends an email with the browser label and time in UTC. Using a recovery code on a new browser sends one combined notice. A failed attempt or an unfinished passkey prompt sends no email. If you don’t recognise a sign-in, check **Active sessions**, sign out other browsers and change your password.

`GET /auth/security-activity` returns only the signed-in user’s events. PortView skips shared demo accounts and addresses in `PASSWORD_LOCKED_EMAILS`. Activity stays separate from portfolio audit history.

Each event includes a short browser label. For successful sign-ins, PortView stores an account-specific hash of the random browser cookie. The cookie survives sign-out and cannot grant access. History omits IP addresses, raw browser headers, session tokens, passwords and recovery codes.

## Global search

After signing in, select the magnifying glass in the header or press `⌘ K` or `Ctrl K`. The shortcut is disabled while you edit a field or use another dialog. Leave the field blank for quick links, or try one of these searches.

- Enter `BHP` or `BHP.AX` to open the security or manage it on your watchlist. Operations can also open **Record trade**. Both forms start with the ticker selected and require you to save any changes.
- Combine search terms such as `materials equity` to filter active securities by name, sector or asset class. Use **Security catalogue → Archived** to find archived tickers.
- Try `dividends`, `drawdown` or `notification settings` to jump to a page. Assistant and Research appear only when AI is enabled for your account.
- Enter a view name or try `saved views`. Add `holdings` or `trades` to narrow the results.

Use the up and down arrows to move through the first 12 matches. Press Enter to open a result or Escape to close search. On touch screens, tap a result.

PortView loads active securities and your saved views separately when you open search. It filters both in the browser, so typing sends no search terms to the server. If one list fails to load, you can still search pages and any available results. Select **Try again** to retry without clearing your search.

## Personal saved views

Filter and sort the records on **Holdings** or **Trades**, then select **Saved views → Save current view**. Give the view a unique name of up to 60 characters and select **Save view**. Each personal account can store 20 views across both pages. Shared demo accounts can still filter and sort the tables.

- **Holdings** remembers your column choices, ticker or name search, sector, asset class, closed positions setting and **As at** date. Leave the date blank to see the latest positions. The layout adapts to the screen when you reopen a view.
- **Trades** remembers the ticker, side, date range and sort order. A saved view opens on the first page. CSV exports use the current filters and sort order across all matching trades.

Open a view from **Saved views** on either page, a dashboard pin, global search or a browser bookmark. The link contains only the view ID and requires the same account. Each visit loads the latest records for the selected dates. Saving or deleting a view leaves the portfolio unchanged.

When you change a filter, column or sort order, **Modified** appears. Choose **Reset** to restore the saved settings or **Exit view** to leave the view. In **Saved views**, choose **Update view** to rename it or save your changes, **Save as new** to keep a copy, or the bin icon to review and confirm deletion. If another session changed the view, reopen the latest version before updating it.

## Personal dashboard

The Dashboard shows portfolio value, cash balance and net deposits separately for each currency. **View cash activity** opens the matching ledger. When the account holds more than one currency, the Cash page filters to the currency you selected.

In **Portfolio mix**, choose **Assets** to compare holdings with cash or **Positions** to see each security’s share of the total, including cash. Select a ticker to review its price history. For more than four open positions, the three largest are shown individually and the rest are grouped under **Other**.

The mix requires a positive portfolio value, at least one open position, complete cash history and a price for every open position in that currency. Stale prices are flagged. Missing prices leave the full value unavailable. Cash-only balances still appear without a chart.

Use **Dashboard → Jump to** to go straight to portfolio health, market data or a chart. The menu lists available charts in your saved order. Jumping keeps your selected periods and layout. When **Portfolio value over time** comes first, the checks appear beside it on wide screens and below it on smaller screens.

On a personal account, open **Dashboard → Customise**. Shared demo accounts use the default layout.

1. Select any of the five charts and use the up and down arrows to change their order. Portfolio health, balances and warnings stay visible even if you hide every chart.
2. Choose **Pin a saved view** to add a Holdings or Trades shortcut. Use the arrows to reorder pins or the cross to unpin a view. Renaming or deleting a saved view also updates its shortcut.
3. Select **Save changes** to use the layout across devices. **Cancel** discards the draft. To start over, choose **Restore defaults** and save. This restores the original chart order and removes the pins while keeping your saved views.

Charts appear when the underlying data is available. A drawdown link temporarily opens Performance even if you have hidden it. If another session saves a layout while you are editing, select **Reload latest** to discard the older draft and review the new layout.
