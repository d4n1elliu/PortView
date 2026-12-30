import type { Holding } from '../api/types'
import { formatDate } from './format'
import { sumMoney } from './holdings'

/** A holding that has a stored price, so its valuation fields are filled in. */
export interface ValuedHolding extends Holding {
  market_value: string
  unrealised_pnl: string
}

export interface ValuationSummary {
  marketValue: number
  unrealisedPnl: number
  /** Unrealised P&L as a fraction of the cost basis, or null when the cost is zero. */
  unrealisedReturn: number | null
}

export interface ProfitSummary {
  realisedPnl: number
  cashIncome: number
  totalPnl: number | null
}

export interface SectorShare {
  sector: string
  marketValue: number
  /** Share of the total market value, as a fraction. */
  weight: number
}

export function valuedHoldings(holdings: Holding[]): ValuedHolding[] {
  return holdings.filter(
    (holding): holding is ValuedHolding =>
      holding.market_value !== null && holding.unrealised_pnl !== null,
  )
}

export function summariseValuation(holdings: ValuedHolding[]): ValuationSummary {
  const costBasis = sumMoney(holdings.map((holding) => holding.cost_basis))
  const unrealisedPnl = sumMoney(holdings.map((holding) => holding.unrealised_pnl))
  return {
    marketValue: sumMoney(holdings.map((holding) => holding.market_value)),
    unrealisedPnl,
    unrealisedReturn: costBasis === 0 ? null : unrealisedPnl / costBasis,
  }
}

export function summariseProfit(holdings: Holding[]): ProfitSummary {
  const incomplete = holdings.some(
    (holding) => isUnpriced(holding) || Number(holding.oversold_quantity) > 0,
  )
  const income = holdings.map((h) => h.cash_income)
  const realised = holdings.map((holding) => holding.realised_pnl)
  const unrealised = valuedHoldings(holdings).map((holding) => holding.unrealised_pnl)
  return {
    realisedPnl: sumMoney(realised),
    cashIncome: sumMoney(income),
    totalPnl: incomplete ? null : sumMoney([...realised, ...unrealised, ...income]),
  }
}

function isUnpriced(holding: Holding): boolean {
  return Number(holding.quantity) > 0 && holding.market_value === null
}

export function priceCoverage(holdings: Holding[]) {
  const priced = valuedHoldings(holdings)
  const missing = holdings.filter(isUnpriced)
  const stale = priced.filter((holding) => holding.price_status === 'stale')
  const total = priced.length + missing.length
  return {
    total,
    priced,
    missing,
    stale,
    current: priced.length - stale.length,
    partial: missing.length > 0 && priced.length > 0,
    dates: priceDates(priced),
  }
}

export type PriceCoverage = ReturnType<typeof priceCoverage>

/** "Prices as at 13 Nov 2026", or nothing when there is no price date. */
export function pricesAsAt(priceDate: string | null): string {
  return priceDate === null ? '' : `Prices as at ${formatDate(priceDate)}`
}

function priceDates(holdings: ValuedHolding[]): string {
  const dates = holdings
    .map((holding) => holding.price_date)
    .filter((date) => date !== null)
    .sort()
  const first = dates[0]
  const last = dates.at(-1)
  if (!first || !last) return ''
  return first === last
    ? pricesAsAt(first)
    : `Price dates ${formatDate(first)} – ${formatDate(last)}`
}

/** Each sector's market value and share of the total, largest first. */
export function sectorAllocation(holdings: ValuedHolding[]): SectorShare[] {
  const valuesBySector = new Map<string, string[]>()
  for (const holding of holdings) {
    const values = valuesBySector.get(holding.sector) ?? []
    valuesBySector.set(holding.sector, [...values, holding.market_value])
  }

  const total = sumMoney(holdings.map((holding) => holding.market_value))
  return [...valuesBySector]
    .map(([sector, values]) => {
      const marketValue = sumMoney(values)
      return { sector, marketValue, weight: total === 0 ? 0 : marketValue / total }
    })
    .sort((a, b) => b.marketValue - a.marketValue)
}
