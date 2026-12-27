import type { Holding } from '../../api/types'
import { formatCount, formatDate } from '../../lib/format'
import { allPositionsClosed, findOversold } from '../../lib/holdings'
import { priceCoverage } from '../../lib/valuation'
import type { CashBalance } from '../cash/api'

type Check = {
  status: 'pending' | 'review' | 'complete'
  summary: string
}

function checkCash(balances: CashBalance[], holdings: Holding[]): Check {
  const shortfall = balances.find((balance) => balance.first_shortfall_on)
  if (shortfall?.first_shortfall_on) {
    return {
      status: 'review',
      summary:
        shortfall.currency +
        ' cash fell below zero on ' +
        formatDate(shortfall.first_shortfall_on) +
        '.',
    }
  }
  const funded = new Set(balances.filter((b) => Number(b.deposits) > 0).map((b) => b.currency))
  const unfunded = holdings.find((holding) => !funded.has(holding.currency))
  if (unfunded) {
    return {
      status: 'review',
      summary: 'No deposit recorded for ' + unfunded.currency + ' trades.',
    }
  }
  if (!funded.size) return { status: 'pending', summary: 'No deposits recorded yet.' }
  return { status: 'complete', summary: 'Deposits recorded with no cash shortfalls.' }
}

function checkPrices(holdings: Holding[], oversold: boolean): Check {
  if (allPositionsClosed(holdings) && !oversold) {
    return { status: 'complete', summary: 'All positions are closed. No prices needed.' }
  }
  const { total, stale, missing } = priceCoverage(
    holdings.filter((holding) => Number(holding.quantity) > 0),
  )
  if (!total) return { status: 'pending', summary: 'Waiting for an open position.' }
  if (missing.length || stale.length) {
    const issues = [
      missing.length && formatCount(missing.length, 'missing price', 'missing prices'),
      stale.length && formatCount(stale.length, 'stale price', 'stale prices'),
    ]
    const affected = [...missing, ...stale]
    const tickers =
      affected.length <= 3 ? ' (' + affected.map((item) => item.ticker).join(', ') + ')' : ''
    return { status: 'review', summary: issues.filter(Boolean).join(' and ') + tickers + '.' }
  }
  return { status: 'complete', summary: 'Prices are current for all open positions.' }
}

export function setupChecks(holdings: Holding[], balances: CashBalance[]) {
  const oversold = findOversold(holdings).length > 0 || balances.some((balance) => balance.oversold)
  const trades: Check = oversold
    ? { status: 'review', summary: 'Sales exceed the units held. Check for missing buys.' }
    : holdings.length
      ? {
          status: 'complete',
          summary:
            'Trades recorded for ' + formatCount(holdings.length, 'security', 'securities') + '.',
        }
      : { status: 'pending', summary: 'No trades recorded yet.' }
  return {
    cash: checkCash(balances, holdings),
    trades,
    prices: checkPrices(holdings, oversold),
  }
}
