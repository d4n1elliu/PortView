import { expect, it } from 'vitest'

import { asOf, cash, deposits, holdings, periods, total, valueHistory } from './portfolio'

it('reconciles every sample holding with the opening and closing portfolio values', () => {
  const invested = holdings.reduce((sum, h) => sum + h.units * h.cost, 0)
  const value = holdings.reduce((sum, h) => sum + h.units * h.price, 0)
  const gain = holdings.reduce((sum, h) => sum + h.gain, 0)
  expect(cash + invested).toBeCloseTo(deposits)
  expect(cash + value).toBeCloseTo(total)
  expect(gain).toBeCloseTo(total - deposits)
  for (const position of holdings) {
    const basis = position.cost * position.units
    expect(position.returnFraction * basis).toBeCloseTo(position.gain)
  }
  expect(valueHistory('1 year').values[0]).toBe(deposits)
})

it.each(periods)('shows consistent values and dates over %s', (period) => {
  const { dates, values, change, fraction } = valueHistory(period)
  expect(dates).toEqual([...new Set(dates)].sort())
  expect(dates.at(-1)).toBe(asOf)
  expect(values.at(-1)).toBe(total)
  expect(change).toBe(total - values[0])
  expect(fraction).toBeCloseTo(change / values[0])
})
