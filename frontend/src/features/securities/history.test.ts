import { describe, expect, it } from 'vitest'

import { priceWindow } from './history'

const prices = [
  { date: '2023-03-30', close: '50' },
  { date: '2023-03-31', close: '30' },
  { date: '2023-09-29', close: '20' },
  { date: '2023-12-31', close: '25' },
  { date: '2024-02-28', close: '23' },
  { date: '2024-02-29', close: '24' },
  { date: '2024-03-01', close: '21' },
  { date: '2024-03-31', close: '27' },
]

describe('priceWindow', () => {
  it('anchors calendar ranges to the last close, including a leap day at month end', () => {
    expect(priceWindow(prices, '1M')).toEqual({
      first: '2024-02-29',
      last: '2024-03-31',
      prices: prices.slice(-3),
      low: 21,
      high: 27,
      change: 0.125,
    })
    expect(priceWindow(prices, '3M')?.first).toBe('2023-12-31')
    expect(priceWindow(prices, '6M')?.first).toBe('2023-12-31')
    expect(priceWindow(prices, '1Y')?.first).toBe('2023-03-31')
    expect(priceWindow(prices, 'All')?.prices).toEqual(prices)
  })

  it('does not invent a change for an empty or single-close range', () => {
    expect(priceWindow([], 'All')).toBeNull()
    expect(priceWindow(prices.slice(0, 3), '1M')?.change).toBeNull()
    expect(priceWindow(prices.slice(0, 3), 'All')?.change).toBeCloseTo(-0.6)
  })
})
