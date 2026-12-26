import { request, requestFile } from './client'
import type { Holding } from './types'

export interface StatementFilters {
  date_from: string
  date_to: string
  currency: string
}

export interface PositionMark {
  quantity: string
  price: string | null
  price_date: string | null
  price_status: Holding['price_status']
  value: string | null
}

export interface StatementPosition {
  ticker: string
  name: string
  sector: string
  opening: PositionMark
  closing: PositionMark
  trade_cash: string | null
  income: string
  pnl: string | null
  oversold: boolean
}

interface Balance {
  as_of: string
  holdings: string | null
  cash: string | null
  total: string | null
}

export interface Statement extends StatementFilters {
  version: string
  market_date: string
  currencies: string[]
  opening: Balance
  closing: Balance
  deposits: string
  withdrawals: string
  purchases: string
  sales: string | null
  income: string
  pnl: string | null
  first_shortfall_on: string | null
  positions: StatementPosition[]
  has_history: boolean
}

function query({ date_from, date_to, currency }: StatementFilters) {
  return new URLSearchParams({ date_from, date_to, currency })
}

export function getStatement(filters: StatementFilters | undefined, signal: AbortSignal) {
  return request<Statement>('/portfolio/statement' + (filters ? '?' + query(filters) : ''), {
    signal,
  })
}

export function exportPositions(report: Statement) {
  const params = query(report)
  params.set('version', report.version)
  return requestFile('/portfolio/statement/positions.csv?' + params)
}
