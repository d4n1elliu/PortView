import { request } from './client'
import type {
  ContributionReport,
  PeriodReturn,
  PortfolioHistoryPoint,
  PortfolioPerformance,
  PortfolioValueHistory,
  ReturnBasis,
  PerformancePeriod,
  RiskReport,
} from './types'

/** Fetch the value of the portfolio on each priced date, oldest first. */
export async function listPortfolioHistory(currency: string, signal: AbortSignal) {
  const points = await request<PortfolioHistoryPoint[]>('/portfolio/history', { signal })
  if (points.some((point) => point.currency && point.currency !== currency)) {
    throw new Error(
      'Holdings history does not match the portfolio currency. Refresh the dashboard.',
    )
  }
  return points
}

export async function getPortfolioValueHistory(
  currency: string,
  period: PerformancePeriod,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ currency, period })
  const data = await request<PortfolioValueHistory>('/portfolio/value-history?' + params, {
    signal,
  })
  if (data.currency !== currency || data.period !== period) {
    throw new Error('The value history does not match the selected currency and period.')
  }
  return data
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

export async function getReturnContributions(
  basis: ReturnBasis,
  period: PeriodReturn,
  asOf: string | null,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ basis, period: period.period })
  const report = await request<ContributionReport>('/portfolio/contributions?' + params, { signal })
  if (
    report.basis !== basis ||
    report.period !== period.period ||
    report.start_date !== period.start_date ||
    report.as_of !== asOf ||
    report.portfolio_return !== period.portfolio_return
  ) {
    throw new Error(
      'Contributions do not match the selected performance figures. Refresh the dashboard.',
    )
  }
  return report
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
