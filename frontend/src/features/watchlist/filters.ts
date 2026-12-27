import type { WatchlistItem } from './api'

export const filters = [
  { key: 'all', label: 'All securities' },
  { key: 'reached', label: 'Targets reached' },
  { key: 'pending', label: 'Pending targets' },
  { key: 'watching', label: 'No target' },
  { key: 'review', label: 'Needs attention' },
] as const

export type WatchlistFilter = (typeof filters)[number]['key']

export function matches(item: WatchlistItem, filter: WatchlistFilter) {
  if (filter === 'all') return true
  if (filter === 'review') return item.status === 'review' || item.price_status !== 'current'
  return item.status === filter
}
