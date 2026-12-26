import type { AllocationReport } from '../api/allocation'

export interface PriceMove {
  scope: 'Sector' | 'Holding'
  name: string
  change: string
}

export interface Scenario {
  market: string
  overrides: PriceMove[]
}

interface ScenarioPosition {
  ticker: string
  sector: string | null
  current: bigint
  projected: bigint
}

function cents(value: string) {
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole + fraction.padEnd(2, '0'))
}

export function scenarioBase(report: AllocationReport) {
  if (report.warnings.length || report.total_value === null) return null
  const total = cents(report.total_value)
  if (total <= 0n) return null
  const trades = new Map(report.simulation?.trades.map((trade) => [trade.ticker, trade]))
  const positions: ScenarioPosition[] = []
  let current = 0n
  let projected = 0n
  for (const row of report.rows) {
    if (row.value === null) return null
    const value = cents(row.value)
    current += value
    if (row.ticker === null) {
      projected += report.simulation ? cents(report.simulation.projected_cash) : value
      continue
    }
    if (row.price_status !== 'current') return null
    const trade = trades.get(row.ticker)
    if (trade && trade.projected_value == null) return null
    const after = trade ? cents(trade.projected_value) : value
    projected += after
    positions.push({
      ticker: row.ticker,
      sector: row.sector,
      current: value,
      projected: after,
    })
  }
  if (current !== total || projected !== total) return null
  return { total, positions, hasPreview: report.simulation !== null }
}

export function validMove(value: string) {
  return /^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value) && Math.abs(Number(value)) <= 100
}

// Round each holding's change to cents, with half cents rounded away from zero.
function impact(value: bigint, change: string) {
  const points = BigInt(Math.round(Math.abs(Number(change)) * 100))
  const amount = (value * points + 5000n) / 10000n
  return Number(change) < 0 ? -amount : amount
}

export function comparePrices(
  base: NonNullable<ReturnType<typeof scenarioBase>>,
  scenario: Scenario,
) {
  const { market, overrides } = scenario
  if (!validMove(market) || overrides.some((move) => !validMove(move.change))) return null
  const sectors = new Map<string, string>()
  const holdings = new Map<string, string>()
  for (const { scope, name, change } of overrides) {
    const group = scope === 'Sector' ? sectors : holdings
    group.set(name, change)
  }

  let current = 0n
  let projected = 0n
  const rows = base.positions.map((position) => {
    const { ticker, sector } = position
    const move = holdings.get(ticker) ?? sectors.get(sector ?? '') ?? market
    const before = impact(position.current, move)
    const after = impact(position.projected, move)
    current += before
    projected += after
    return { ticker, sector, move, before, after }
  })
  return { rows, current, projected: base.hasPreview ? projected : null }
}
