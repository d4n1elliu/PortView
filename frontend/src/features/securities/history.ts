import type { SecurityPrice } from '../../api/types'
import { parseDate, toIsoDate } from '../../lib/dates'

export const PERIODS = ['1M', '3M', '6M', '1Y', 'All'] as const
export type Period = (typeof PERIODS)[number]
const months = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 }

function startDate(end: string, period: Period) {
  if (period === 'All') return ''
  const date = parseDate(end)
  const day = date.getDate()
  // Clamp month ends so 31 March starts at the last day of February.
  date.setMonth(date.getMonth() - months[period] + 1, 0)
  date.setDate(Math.min(day, date.getDate()))
  return toIsoDate(date)
}

export function priceWindow(prices: SecurityPrice[], period: Period) {
  const last = prices.at(-1)
  if (!last) return null
  const start = startDate(last.date, period)
  const selected = prices.filter((price) => price.date >= start)
  const first = selected[0]
  const opening = Number(first.close)
  let low = opening
  let high = opening
  for (const price of selected) {
    low = Math.min(low, Number(price.close))
    high = Math.max(high, Number(price.close))
  }
  return {
    prices: selected,
    first: first.date,
    last: last.date,
    low,
    high,
    change: selected.length > 1 && opening > 0 ? Number(last.close) / opening - 1 : null,
  }
}
