import { parseDate, toIsoDate } from '../../lib/dates'
import type { QualityIssue } from './api'

export const categories = ['All', 'Cash', 'Trades', 'Prices'] as const
export type Category = (typeof categories)[number]
export type Priority = 'Critical' | 'Warning'

export const issueTypes = {
  cash_shortfall: { category: 'Cash', label: 'Cash shortfall', priority: 'Critical', order: 0 },
  missing_deposit: {
    category: 'Cash',
    label: 'No deposit recorded',
    priority: 'Warning',
    order: 3,
  },
  oversold: { category: 'Trades', label: 'Oversold', priority: 'Critical', order: 0 },
  missing_price: { category: 'Prices', label: 'Missing price', priority: 'Critical', order: 1 },
  stale_price: { category: 'Prices', label: 'Stale price', priority: 'Warning', order: 2 },
} as const satisfies Record<
  QualityIssue['kind'],
  { category: Exclude<Category, 'All'>; label: string; priority: Priority; order: number }
>

export function categoryOf(issue: QualityIssue) {
  return issueTypes[issue.kind].category
}

export function issueKey(issue: QualityIssue) {
  return categoryOf(issue) + ':' + ('ticker' in issue ? issue.ticker : issue.currency)
}

export interface Filters {
  category: Category
  currency: string
  priority?: Priority
  query?: string
  returnsOnly?: boolean
  offset: number
}

export interface Review extends Filters {
  fromSetup: boolean
  reviewed: string
  secondary?: boolean
}

interface TradeTarget {
  ticker: string
  date: string
  id: number
  number: number
}

export interface ReviewLink {
  fromQuality: Review
  cashDate?: string
  trade?: TradeTarget
  catalogueTicker?: string
}

function validDate(day: unknown): day is string {
  return (
    typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && toIsoDate(parseDate(day)) === day
  )
}

function validTicker(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z0-9]{1,12}$/.test(value)
}

export function reviewTarget(state: ReviewLink | null) {
  if (!state?.fromQuality) return {}
  const { cashDate, trade, catalogueTicker } = state
  return {
    cashDate: validDate(cashDate) ? cashDate : undefined,
    catalogueTicker: validTicker(catalogueTicker) ? catalogueTicker : undefined,
    trade:
      trade &&
      validTicker(trade.ticker) &&
      validDate(trade.date) &&
      Number.isSafeInteger(trade.id) &&
      trade.id > 0 &&
      Number.isSafeInteger(trade.number) &&
      trade.number > 0
        ? trade
        : undefined,
  }
}
