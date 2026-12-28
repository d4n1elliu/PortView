import type { AllocationReport, AllocationRow } from '../../api/allocation'
import { formatQuantity, NO_VALUE } from '../../lib/format'
import { sumMoney } from '../../lib/holdings'

export interface Position extends AllocationRow {
  projected_pct: string | null
  projected_value: string | null
}

export function positionsFor({ rows, simulation }: AllocationReport): Position[] {
  const trades = new Map(simulation?.trades.map((trade) => [trade.ticker, trade]))
  return rows.map((row) => {
    if (!simulation) return { ...row, projected_pct: null, projected_value: null }
    if (row.ticker === null) {
      return {
        ...row,
        projected_pct: simulation.projected_cash_pct,
        projected_value: simulation.projected_cash,
      }
    }
    const trade = trades.get(row.ticker)
    return {
      ...row,
      projected_pct: trade?.projected_pct ?? row.weight_pct,
      projected_value: trade?.projected_value ?? row.value,
    }
  })
}

export function percent(value: string | number | null) {
  return value === null ? NO_VALUE : formatQuantity(value) + '%'
}

export type MixView = 'Current' | 'Target' | 'Projected'

const colours = ['text-blue-600', 'text-indigo-500', 'text-amber-500', 'text-sky-500']

function largestWeight(row: Position) {
  return Math.max(Number(row.weight_pct), Number(row.target_pct), Number(row.projected_pct))
}

export function mixSlices(rows: Position[], view: MixView, total: number) {
  const amount =
    view === 'Target' ? 'target_pct' : view === 'Projected' ? 'projected_value' : 'value'
  const weight =
    view === 'Target' ? 'target_pct' : view === 'Projected' ? 'projected_pct' : 'weight_pct'
  const cash = rows.find((row) => row.ticker === null)
  if (!cash || total <= 0 || rows.some((row) => row[amount] === null || row[weight] === null)) {
    return []
  }

  // Keep the same securities and colours as the user compares allocations.
  const ranked = rows
    .filter((row) => row.ticker !== null)
    .sort((a, b) => largestWeight(b) - largestWeight(a))
  const limit = ranked.length > colours.length ? colours.length - 1 : ranked.length
  const slices = ranked.slice(0, limit).map((row, index) => ({
    name: row.ticker!,
    colour: colours[index],
    amount: Number(row[amount]),
    weight: Number(row[weight]),
  }))
  const other = ranked.slice(limit)
  if (other.length) {
    const combined = sumMoney(other.map((row) => row[amount]!))
    slices.push({
      name: 'Other (' + other.length + ')',
      colour: 'text-slate-400',
      amount: combined,
      weight: view === 'Target' ? combined : Math.round((combined / total) * 10000) / 100,
    })
  }
  slices.push({
    name: 'Cash',
    colour: 'text-teal-600',
    amount: Number(cash[amount]),
    weight: Number(cash[weight]),
  })
  return slices
}
