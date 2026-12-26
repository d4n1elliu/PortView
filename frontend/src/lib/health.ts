import type { HealthAlert, HealthReport } from '../api/health'
import { ROUTES, securityPath } from '../routes'
import { formatDate, formatQuantity } from './format'

export const severities = ['Critical', 'Warning', 'Review'] as const
export type Severity = (typeof severities)[number]

interface Issue {
  severity: Severity
  title: string
  detail: string
  action: string
  path: string
}

function describe(alert: HealthAlert): Issue {
  const { currency } = alert
  const allocation = ROUTES.allocation + '?currency=' + currency
  switch (alert.kind) {
    case 'missing_price':
      return {
        severity: 'Critical',
        title: alert.ticker + ' · Missing price',
        detail: 'The open position has no closing price for its ' + currency + ' valuation.',
        action: 'Check prices',
        path: securityPath(alert.ticker),
      }
    case 'stale_price':
      return {
        severity: 'Warning',
        title: alert.ticker + ' · Stale price',
        detail:
          'The last close' +
          (alert.price_date ? ' on ' + formatDate(alert.price_date) : '') +
          ' is more than three weekdays old.',
        action: 'Check prices',
        path: securityPath(alert.ticker),
      }
    case 'oversold':
      return {
        severity: 'Critical',
        title: alert.ticker + ' · Oversold position',
        detail:
          'Sales exceeded holdings by ' +
          formatQuantity(alert.units) +
          (Number(alert.units) === 1 ? ' unit.' : ' units.'),
        action: 'Review trades',
        path: securityPath(alert.ticker),
      }
    case 'cash_shortfall':
      return {
        severity: 'Critical',
        title: currency + ' · Cash shortfall',
        detail:
          'Cash first fell below zero on ' +
          formatDate(alert.first_shortfall_on) +
          '. Check for missing deposits.',
        action: 'Check cash history',
        path: ROUTES.cash + '?currency=' + currency,
      }
    case 'drift':
      return {
        severity: 'Review',
        title: (alert.ticker ?? currency + ' cash') + ' · Allocation drift',
        detail:
          formatQuantity(Math.abs(Number(alert.drift_pp))) +
          ' pp ' +
          (Number(alert.drift_pp) > 0 ? 'above' : 'below') +
          ' the ' +
          formatQuantity(alert.target_pct) +
          '% target. Alert limit ' +
          formatQuantity(alert.limit_pp) +
          ' pp.',
        action: 'Review ' + currency + ' allocation',
        path: allocation,
      }
    case 'concentration':
      return {
        severity: 'Warning',
        title: alert.ticker + ' · Concentrated holding',
        detail:
          formatQuantity(alert.weight_pct) +
          '% of the ' +
          currency +
          ' portfolio, above the ' +
          formatQuantity(alert.limit_pct) +
          '% limit.',
        action: 'Review ' + currency + ' allocation',
        path: allocation,
      }
  }
}

export function healthIssues({ alerts, drawdown }: HealthReport, limit: number) {
  const issues = alerts.map(describe)
  if (drawdown && Number(drawdown.decline_pct) >= limit) {
    issues.push({
      severity: 'Warning',
      title: 'Drawdown reached the ' + formatQuantity(limit) + '% limit',
      detail:
        'On ' +
        formatDate(drawdown.as_of) +
        ', total return was ' +
        formatQuantity(Number(drawdown.decline_pct).toFixed(2)) +
        '% below its ' +
        formatDate(drawdown.peak_date) +
        ' peak.',
      action: 'View drawdown',
      path: ROUTES.dashboard + '#drawdown',
    })
  }
  return issues.sort((a, b) => severities.indexOf(a.severity) - severities.indexOf(b.severity))
}
