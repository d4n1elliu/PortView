import { expect, it } from 'vitest'
import { comparePrices, validMove } from './priceScenarios'
import type { Scenario } from './priceScenarios'

const base = {
  total: 100000n,
  hasPreview: true,
  positions: [
    { ticker: 'BHP', sector: 'Materials', current: 60000n, projected: 20000n },
    { ticker: 'RIO', sector: 'Materials', current: 10000n, projected: 0n },
    { ticker: 'CBA', sector: 'Financials', current: 0n, projected: 50000n },
  ],
}

it('applies only the most specific change to each holding, including exits and purchases', () => {
  const scenario: Scenario = {
    market: '-10',
    overrides: [
      { scope: 'Holding', name: 'BHP', change: '5.25' },
      { scope: 'Sector', name: 'Materials', change: '-25' },
    ],
  }
  const result = comparePrices(base, scenario)
  expect(result?.rows.map((row) => [row.ticker, row.before, row.after])).toEqual([
    ['BHP', 3150n, 1050n],
    ['RIO', -2500n, 0n],
    ['CBA', 0n, -5000n],
  ])
  expect(result?.current).toBe(650n)
  expect(result?.projected).toBe(-3950n)
})

it('keeps cash unchanged even after a complete loss and distinguishes no preview from a flat one', () => {
  const loss = comparePrices(base, { market: '-100', overrides: [] })
  expect(loss?.current).toBe(-70000n)
  expect(loss?.projected).toBe(-70000n)
  const flat = { market: '0', overrides: [] }
  expect(comparePrices(base, flat)?.projected).toBe(0n)
  expect(comparePrices({ ...base, hasPreview: false }, flat)?.projected).toBeNull()
})

it('rounds positive and negative half-cent moves symmetrically before summing', () => {
  const small = {
    ...base,
    total: 300n,
    positions: base.positions.map((row) => ({ ...row, current: 100n, projected: 100n })),
  }
  expect(comparePrices(small, { market: '0.50', overrides: [] })?.current).toBe(3n)
  expect(comparePrices(small, { market: '-0.50', overrides: [] })?.current).toBe(-3n)
  expect(comparePrices(small, { market: '0.49', overrides: [] })?.current).toBe(0n)
})

it('accepts signed percentages in range and rejects invalid inputs instead of using a fallback', () => {
  for (const value of ['+100', '-100', '0.01', '-.75', '0']) expect(validMove(value)).toBe(true)
  for (const value of ['', ' ', '-100.01', '100.01', '0.001', '5e1', 'NaN', 'Infinity']) {
    expect(comparePrices(base, { market: value, overrides: [] })).toBeNull()
    expect(
      comparePrices(base, {
        market: '0',
        overrides: [{ scope: 'Sector', name: 'Materials', change: value }],
      }),
    ).toBeNull()
  }
})
