import { request } from './client'
import type { PortfolioHistoryPoint, PortfolioPerformance, ReturnBasis } from './types'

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
