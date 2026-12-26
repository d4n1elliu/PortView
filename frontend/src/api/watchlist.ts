import { request } from './client'

export type Direction = 'at_or_above' | 'at_or_below'

export interface PriceTarget {
  direction: Direction
  price: string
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
