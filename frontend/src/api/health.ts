import { request } from './client'

export type HealthAlert = { currency: string } & (
  | { kind: 'missing_price' | 'stale_price'; ticker: string; price_date: string | null }
  | { kind: 'oversold'; ticker: string; units: string }
  | { kind: 'cash_shortfall'; first_shortfall_on: string }
  | { kind: 'drift'; ticker: string | null; drift_pp: string; target_pct: string; limit_pp: string }
  | { kind: 'concentration'; ticker: string; weight_pct: string; limit_pct: string }
)

export interface HealthReport {
  as_of: string
  has_activity: boolean
  alerts: HealthAlert[]
  unavailable: string[]
  drawdown: { as_of: string; peak_date: string; decline_pct: string } | null
}

export function getPortfolioHealth(signal: AbortSignal) {
  return request<HealthReport>('/portfolio/health', { signal })
}
