import { postNoContent, request, requestNoContent, requestRows } from '../../api/client'
import type { paths } from '../../api/generated/schema'

const EMAIL_SETTINGS = '/watchlist/alerts/email'

type Watchlist = paths['/watchlist']['get']['responses'][200]['content']['application/json']
type WatchInput = paths['/watchlist/{ticker}']['put']['requestBody']['content']['application/json']
type AlertPage = paths['/watchlist/alerts']['get']['responses'][200]['content']['application/json']
type ReadAlerts =
  paths['/watchlist/alerts/read']['post']['requestBody']['content']['application/json']
type EmailSettings = paths[typeof EMAIL_SETTINGS]
type EmailPreference = EmailSettings['put']['requestBody']['content']['application/json']

export type WatchlistItem = Watchlist[number]
export type Direction = NonNullable<WatchInput['target']>['direction']
export type PriceAlert = AlertPage['items'][number]
export type AlertEmailSettings =
  EmailSettings['get']['responses'][200]['content']['application/json']

export function listPriceAlerts(
  unreadOnly: boolean,
  limit: number,
  offset: number,
  signal: AbortSignal,
  ticker = '',
) {
  const params = new URLSearchParams({
    unread_only: String(unreadOnly),
    limit: String(limit),
    offset: String(offset),
  })
  if (ticker) params.set('ticker', ticker)
  return request<AlertPage>('/watchlist/alerts?' + params, { signal })
}

export async function unreadPriceAlerts(signal: AbortSignal) {
  const page = await listPriceAlerts(true, 1, 0, signal)
  return page.unread
}

export function markAlertsRead(ids: number[]) {
  return postNoContent('/watchlist/alerts/read', { ids } satisfies ReadAlerts)
}

export function getAlertEmailSettings(signal: AbortSignal) {
  return request<AlertEmailSettings>(EMAIL_SETTINGS, { signal })
}

export function setAlertEmails(enabled: boolean) {
  return request<AlertEmailSettings>(EMAIL_SETTINGS, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled } satisfies EmailPreference),
  })
}

export function getWatchlist(signal: AbortSignal) {
  return requestRows<WatchlistItem>('/watchlist', { signal })
}

export function saveWatch(ticker: string, target: WatchInput['target']) {
  return requestNoContent('/watchlist/' + encodeURIComponent(ticker), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target } satisfies WatchInput),
  })
}

export function removeWatch(ticker: string) {
  return requestNoContent('/watchlist/' + encodeURIComponent(ticker), { method: 'DELETE' })
}
