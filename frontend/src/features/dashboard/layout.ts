import type { ChartId, Layout } from './api'

export const chartNames: Record<ChartId, string> = {
  value_history: 'Portfolio value over time',
  performance: 'Performance',
  holdings_history: 'Holdings value and cost basis',
  sector_allocation: 'Sector allocation',
  unrealised_pnl: 'Unrealised P&L by holding',
}

export const defaultCharts = Object.keys(chartNames) as ChartId[]

export function pinnedViews(views: Layout['views'], ids: string[]) {
  return ids.flatMap((id) => views.find((view) => view.id === id) ?? [])
}

export function sameOrder(items: string[], other: string[]) {
  return items.length === other.length && items.every((item, index) => item === other[index])
}

export function move<T>(items: T[], index: number, step: -1 | 1) {
  const target = index + step
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items
  const next = [...items]
  next[index] = items[target]
  next[target] = items[index]
  return next
}
