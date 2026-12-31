import { sumMoney } from '../../lib/holdings'

const positions = [
  { ticker: 'HBR', name: 'Harbour Bank', sector: 'Financials', units: 800, cost: 32, price: 36.8 },
  { ticker: 'SOL', name: 'Solano Energy', sector: 'Energy', units: 550, cost: 42, price: 49.6 },
  { ticker: 'WGS', name: 'Westgate Stores', sector: 'Retail', units: 500, cost: 39, price: 36.2 },
  {
    ticker: 'PNE',
    name: 'Pine Systems',
    sector: 'Technology',
    units: 1000,
    cost: 15,
    price: 16.42,
  },
  {
    ticker: 'CST',
    name: 'Coast Freight',
    sector: 'Industrials',
    units: 400,
    cost: 25.75,
    price: 24.2,
  },
] as const

export const holdings = positions.map((row) => ({
  ...row,
  market_value: (row.units * row.price).toFixed(2),
  gain: row.units * (row.price - row.cost),
  returnFraction: row.price / row.cost - 1,
}))

export const deposits = 100000
export const cash = deposits - sumMoney(positions.map((row) => (row.units * row.cost).toFixed(2)))
export const total = cash + sumMoney(holdings.map((row) => row.market_value))
export const asOf = '2026-06-30'

const history: [string, number][] = [
  ['2025-06-30', deposits],
  ['2025-07-15', 100650],
  ['2025-07-31', 100320],
  ['2025-08-15', 101570],
  ['2025-08-29', 102150],
  ['2025-09-15', 101210],
  ['2025-09-30', 101330],
  ['2025-10-15', 102680],
  ['2025-10-31', 102470],
  ['2025-11-14', 102910],
  ['2025-11-28', 104130],
  ['2025-12-15', 103490],
  ['2025-12-31', 104250],
  ['2026-01-15', 105110],
  ['2026-01-30', 104880],
  ['2026-02-13', 103180],
  ['2026-02-27', 102350],
  ['2026-03-16', 103820],
  ['2026-03-31', 104050],
  ['2026-04-15', 105390],
  ['2026-04-30', 104760],
  ['2026-05-15', 105950],
  ['2026-05-29', 106560],
  ['2026-06-15', 106150],
  [asOf, total],
]

export const periods = ['3 months', '6 months', '1 year'] as const
export type Period = (typeof periods)[number]

export function valueHistory(period: Period) {
  const months = { '3 months': 3, '6 months': 6, '1 year': 12 }[period]
  const points = history.slice(-(2 * months + 1))
  const dates = points.map(([date]) => date)
  const values = points.map(([, value]) => value)
  return { dates, values, change: total - values[0], fraction: total / values[0] - 1 }
}
