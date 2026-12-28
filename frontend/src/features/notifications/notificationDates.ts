import { toIsoDate } from '../../lib/dates'
import type { NotificationItem } from './api'

export type Period = 'all' | 'week' | 'month'

export function notificationDay({ occurred_at, event }: NotificationItem) {
  if (occurred_at) return toIsoDate(new Date(occurred_at))
  return event.category === 'watchlist' ? event.price_date : ''
}

export function periodStart(period: Period, now = new Date()) {
  if (period === 'all') return undefined
  const start = new Date(now)
  start.setDate(start.getDate() - (period === 'week' ? 6 : 29))
  start.setHours(0, 0, 0, 0)
  // Send the local offset so date-only price crossings keep the same calendar boundary.
  const offset = -start.getTimezoneOffset()
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')
  const minutes = String(Math.abs(offset) % 60).padStart(2, '0')
  return `${toIsoDate(start)}T00:00:00${offset < 0 ? '-' : '+'}${hours}:${minutes}`
}
