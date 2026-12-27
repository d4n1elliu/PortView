import { parseDate, toIsoDate } from '../../lib/dates'
import type { QualityIssue } from './api'

export const categories = ['All', 'Cash', 'Trades', 'Prices'] as const
export type Category = (typeof categories)[number]

export function categoryOf(issue: QualityIssue) {
  switch (issue.kind) {
    case 'cash_shortfall':
    case 'missing_deposit':
      return 'Cash'
    case 'oversold':
      return 'Trades'
    default:
      return 'Prices'
  }
}

export function issueKey(issue: QualityIssue) {
  return categoryOf(issue) + ':' + ('ticker' in issue ? issue.ticker : issue.currency)
}

export interface Review {
  category: Category
  currency: string
  fromSetup: boolean
  reviewed: string
  offset: number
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
