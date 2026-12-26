import { request } from './client'
import type {
  PortfolioHistoryPoint,
  PortfolioPerformance,
  ReturnBasis,
  PerformancePeriod,
  RiskReport,
} from './types'

/** Fetch the value of the portfolio on each priced date, oldest first. */
export function listPortfolioHistory(signal?: AbortSignal): Promise<PortfolioHistoryPoint[]> {
  return request<PortfolioHistoryPoint[]>('/portfolio/history', { signal })
}

/** Fetch the time-weighted return of the portfolio over each period. */
export async function getPortfolioPerformance(
  basis: ReturnBasis,
  signal?: AbortSignal,
): Promise<PortfolioPerformance> {
  const path = basis === 'total' ? '/portfolio/performance?basis=total' : '/portfolio/performance'
  const data = await request<PortfolioPerformance>(path, { signal })
  if ((basis === 'total') !== (data.attribution !== undefined)) {
    throw new Error('The requested return type is unavailable. Try again after refreshing.')
  }
  return data
}

export async function getPortfolioRisk(
  basis: ReturnBasis,
  period: PerformancePeriod,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ basis, period })
  const data = await request<RiskReport>('/portfolio/risk?' + params, { signal })
  if (data.basis !== basis || data.period !== period) {
    throw new Error('The risk figures do not match the selected return type and period.')
  }
  return data
}
