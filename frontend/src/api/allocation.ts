import { postJson, request } from './client'
import type { Holding } from './types'

export interface AllocationPlan {
  currency: string
  revision: number
  targets: { ticker: string; percent: string }[]
  drift_limit_pp: string
  concentration_limit_pct: string
}

export interface AllocationRow {
  ticker: string | null
  sector: string | null
  quantity: string | null
  price: string | null
  price_date: string | null
  price_status: Holding['price_status']
  value: string | null
  weight_pct: string | null
  target_pct: string | null
  drift_pp: string | null
  outside_limit: boolean
  concentrated: boolean
}

export interface Simulation {
  trades: {
    ticker: string
    side: 'BUY' | 'SELL'
    units: string
    price: string
    amount: string
    projected_value: string
    projected_pct: string
  }[]
  purchases: string
  sales: string
  projected_cash: string
  cash_reserve: string
  projected_cash_pct: string
}

export interface AllocationReport {
  as_of: string
  currencies: string[]
  tickers: string[]
  plan: AllocationPlan
  saved_by: string | null
  saved_at: string | null
  total_value: string | null
  rows: AllocationRow[]
  warnings: string[]
  simulation: Simulation | null
}

export function getAllocation(currency: string, signal: AbortSignal) {
  return request<AllocationReport>('/allocation?currency=' + encodeURIComponent(currency), {
    signal,
  })
}

export function previewTargets(plan: AllocationPlan) {
  return postJson<AllocationReport>('/allocation/preview', plan)
}

export function saveTargets(plan: AllocationPlan) {
  return postJson<AllocationReport>('/allocation', plan)
}
