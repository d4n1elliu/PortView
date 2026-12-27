import { describe, expect, it } from 'vitest'

import { makeHolding, makeUnpricedHolding } from '../../testing/holdings'
import type { CashBalance } from '../cash/api'
import { setupChecks } from './setup'

const cash: CashBalance = {
  currency: 'AUD',
  deposits: '4000.00',
  withdrawals: '0.00',
  trade_cash: '-4000.00',
  income: '0.00',
  balance: '0.00',
  oversold: false,
  first_shortfall_on: null,
}

describe('Portfolio setup checks', () => {
  it('waits for real portfolio activity even when there are no warnings', () => {
    const empty = setupChecks([], [])
    expect(empty.cash.status).toBe('pending')
    expect(empty.trades.status).toBe('pending')
    expect(empty.prices.status).toBe('pending')
    expect(setupChecks([], [{ ...cash, deposits: '0.00' }]).cash.status).toBe('pending')
  })

  it('accepts a fully invested deposit and current prices', () => {
    const checks = setupChecks([makeHolding()], [cash])
    expect(Object.values(checks).every((check) => check.status === 'complete')).toBe(true)
  })

  it('keeps an earlier shortfall visible even after cash recovers', () => {
    const recovered = { ...cash, balance: '10.00', first_shortfall_on: '2026-03-16' }
    expect(setupChecks([makeHolding()], [recovered]).cash).toEqual({
      status: 'review',
      summary: 'AUD cash fell below zero on 16 Mar 2026.',
    })
  })

  it('does not use deposits in one currency to cover another currency', () => {
    const holdings = [makeHolding(), makeHolding({ ticker: 'AAPL', currency: 'USD' })]
    const { cash: result } = setupChecks(holdings, [cash])
    expect(result.status).toBe('review')
    expect(result.summary).toContain('USD')
    expect(setupChecks(holdings, [cash, { ...cash, currency: 'USD' }]).cash.status).toBe('complete')
  })

  it('checks stale and missing prices only on open positions', () => {
    const holdings = [
      makeHolding({ price_status: 'stale' }),
      makeUnpricedHolding({ ticker: 'TLS' }),
      makeUnpricedHolding({ ticker: 'CBA', quantity: '0' }),
    ]
    expect(setupChecks(holdings, [cash]).prices).toEqual({
      status: 'review',
      summary: '1 missing price and 1 stale price (TLS, BHP).',
    })
  })

  it('recognises closed positions without skipping oversold trades', () => {
    const closed = makeUnpricedHolding({ quantity: '0' })
    const valid = setupChecks([closed], [cash])
    expect(valid.trades.status).toBe('complete')
    expect(valid.prices.status).toBe('complete')
    const oversold = setupChecks([{ ...closed, oversold_quantity: '0.000001' }], [cash])
    expect(oversold.trades.status).toBe('review')
    expect(oversold.prices.status).toBe('pending')
    expect(setupChecks([closed], [{ ...cash, oversold: true }]).trades.status).toBe('review')
  })
})
