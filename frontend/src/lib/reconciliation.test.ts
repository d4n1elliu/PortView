import { describe, expect, it } from 'vitest'

import type { StatementPosition } from '../api/statement'
import { brokerPositions, displayAmount, reconcile } from './reconciliation'

const statement = {
  date_to: '2026-03-31',
  currency: 'AUD',
  closing: { as_of: '2026-03-31', holdings: null, total: null, cash: '1000.10' },
  positions: [position('BHP', '10.200000'), position('TLS', '100'), position('RIO', '0.00')],
}

function position(ticker: string, quantity: string, oversold = false): StatementPosition {
  const mark = { quantity, price: null, price_date: null, price_status: null, value: null }
  return {
    ticker,
    name: ticker,
    sector: 'Materials',
    opening: mark,
    closing: mark,
    oversold,
    trade_cash: null,
    income: '0',
    pnl: null,
  }
}

describe('broker CSV', () => {
  it('reads UTF-8, aliases, quoted numbers and extra columns in any order', () => {
    const csv =
      '\uFEFFAs of, ASX Code, Name, Shares, CCY\r\n\r\n2026-03-31, bhp.ax,"Group, Inc.","1,000.000003", aud\r\n'
    expect([...brokerPositions(csv, statement)]).toEqual([['BHP', 1000000003n]])
  })

  it('reads the closing units from a PortView positions export', () => {
    const csv =
      'date_from,date_to,currency,ticker,opening_units,closing_units\n2026-01-01,2026-03-31,AUD,BHP,5,10.2'
    expect(brokerPositions(csv, statement).get('BHP')).toBe(10200000n)
  })

  it.each([
    ['ticker,quantity\n', 'at least one position'],
    ['ticker,value\nBHP,2', 'ticker and quantity'],
    ['ticker,quantity,units\nBHP,2,2', 'only one quantity'],
    ['symbol,units\nBHP,1\nbhp.ax,1', 'Row 3 · Duplicate ticker BHP'],
    ['trade_date,ticker,side,quantity\n2026-03-30,BHP,BUY,2', 'Trade history'],
    ['ticker,quantity,date\nBHP,1,2026-03-20', 'Expected closing date 2026-03-31'],
    ['ticker,quantity,currency\nBHP,1,AUD\nTLS,3,USD', 'Row 3 · Expected currency AUD'],
    ['ticker,quantity,currency\nBHP,1,', 'Expected currency AUD'],
    ['ticker,quantity\n,5', 'Check the ticker'],
    ['ticker,quantity\n=SUM(1),5', 'Check the ticker'],
    ['ticker,quantity\nBHP,1,000', 'Invalid CSV near line 2'],
    ['ticker,quantity\nBHP,"12', 'Invalid CSV'],
    ['ticker,quantity\nBHP,\0', 'UTF-8'],
  ])('refuses invalid input %s', (text, reason) => {
    expect(() => brokerPositions(text, statement)).toThrow(reason)
  })

  it.each(['-1', '1.0000001', 'NaN', '1e3', '', '"2,1"', '3 000', '+2'])(
    'rejects a malformed or unsupported quantity %s',
    (value) => {
      expect(() => brokerPositions('ticker,quantity\nBHP,' + value, statement)).toThrow('Row 2')
    },
  )

  it('rejects a file over the row limit instead of comparing part of it', () => {
    const text = 'ticker,quantity\n' + 'BHP,1\n'.repeat(5001)
    expect(() => brokerPositions(text, statement)).toThrow('5,000')
  })
})

describe('closing balances', () => {
  it('includes both sides, ignores fully closed positions and sorts matches last', () => {
    const positions = brokerPositions('ticker,quantity\nbhp,10.20\nVAS,3\nRIO,0', statement)
    const rows = reconcile(statement, positions, '999.99')
    expect(rows.map((row) => [row.ticker, row.status, row.difference])).toEqual([
      [null, 'Different', -11n],
      ['TLS', 'PortView only', -100000000n],
      ['VAS', 'Broker only', 3000000n],
      ['BHP', 'Match', 0n],
    ])
    expect(displayAmount(rows[0].difference, true, true)).toBe('-0.11')
  })

  it('handles a single fractional unit beyond floating-point precision', () => {
    const report = { ...statement, positions: [position('ABC', '999999999999.000001')] }
    const positions = brokerPositions('ticker,quantity\nABC,999999999999.000002', report)
    const [row] = reconcile(report, positions, '')
    expect(row.status).toBe('Different')
    expect(displayAmount(row.portfolio, false)).toBe('999,999,999,999.000001')
    expect(displayAmount(row.difference, false, true)).toBe('+0.000001')
  })

  it('keeps oversold positions and unreliable cash out of the matches', () => {
    const report = {
      ...statement,
      positions: [position('BHP', '0', true)],
      closing: { ...statement.closing, cash: null },
    }
    const rows = reconcile(report, new Map([['BHP', 0n]]), '0.00')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.status).toBe('Check ledger')
      expect(row.difference).toBeNull()
      expect(displayAmount(row.portfolio, true)).toBe('—')
    }
  })

  it('allows a cash-only check without assuming the broker holds no positions', () => {
    const rows = reconcile(statement, undefined, '1,000.10')
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('Match')
    expect(displayAmount(rows[0].broker, true)).toBe('1,000.10')
    expect(reconcile(statement, undefined, '-0.01')[0].difference).toBe(-100011n)
    expect(() => reconcile(statement, undefined, '0.001')).toThrow('two decimal places')
  })

  it('marks a reported holding in a closed security as broker only', () => {
    const [row] = reconcile(
      { ...statement, positions: [position('RIO', '0')] },
      new Map([['RIO', 1n]]),
      '',
    )
    expect(row.status).toBe('Broker only')
    expect(reconcile({ ...statement, positions: [] }, new Map([['RIO', 0n]]), '')).toEqual([])
  })
})
