import { postJson, request } from './client'
import type { Page } from './types'

export type Direction = 'at_or_above' | 'at_or_below'

export interface PriceTarget {
  direction: Direction
  price: string
}

export interface PriceAlert {
  id: number
  ticker: string
  currency: string
  price_date: string
  close: string
  target: PriceTarget
  is_read: boolean
}

export interface AlertPage extends Page<PriceAlert> {
  unread: number
}

export function listPriceAlerts(
  unreadOnly: boolean,
  limit: number,
  offset: number,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({
    unread_only: String(unreadOnly),
    limit: String(limit),
    offset: String(offset),
  })
  return request<AlertPage>('/watchlist/alerts?' + params, { signal })
}

export async function unreadPriceAlerts(signal: AbortSignal) {
  const page = await listPriceAlerts(true, 1, 0, signal)
  return page.unread
}

export function markAlertsRead(ids: number[]) {
  return postJson<void>('/watchlist/alerts/read', { ids })
}

export interface AlertEmailSettings {
  enabled: boolean
  available: boolean
}

const EMAIL_SETTINGS = '/watchlist/alerts/email'

export function getAlertEmailSettings(signal: AbortSignal) {
  return request<AlertEmailSettings>(EMAIL_SETTINGS, { signal })
}

export function setAlertEmails(enabled: boolean) {
  return request<AlertEmailSettings>(EMAIL_SETTINGS, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  })
}

export interface WatchlistItem {
  ticker: string
  name: string
  currency: string
  close: string | null
  price_date: string | null
  price_status: 'current' | 'stale' | 'missing'
  target: PriceTarget | null
  status: 'watching' | 'pending' | 'reached' | 'review' | 'unavailable'
  move_to_target: string | null
}

export function getWatchlist(signal: AbortSignal) {
  return request<WatchlistItem[]>('/watchlist', { signal })
}

export function saveWatch(ticker: string, target: PriceTarget | null) {
  return request<void>('/watchlist/' + encodeURIComponent(ticker), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target }),
  })
}

export function removeWatch(ticker: string) {
  return request<void>('/watchlist/' + encodeURIComponent(ticker), { method: 'DELETE' })
}
