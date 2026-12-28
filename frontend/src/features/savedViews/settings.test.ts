import { describe, expect, it } from 'vitest'

import { tradeQueryString } from '../../api/trades'
import type { TradesView } from './api'
import {
  describeView,
  filterProblem,
  holdingsView,
  isModified,
  tradeQuery,
  tradesView,
} from './settings'

describe('saved view settings', () => {
  it('flags filters that need correcting before saving', () => {
    expect(filterProblem({ page: 'holdings', search: 'a'.repeat(201) })).toMatch(/200 characters/)
    expect(filterProblem({ page: 'holdings', search: 'a'.repeat(200) })).toBeUndefined()
    const trades = { ...tradesView(tradeQuery()), date_from: '2025-04-01' }
    expect(filterProblem(trades)).toBeUndefined()
    expect(filterProblem({ ...trades, date_to: '2025-03-31' })).toMatch(/end date/)
    expect(filterProblem({ ...trades, date_to: '2025-04-01' })).toBeUndefined()
  })

  it('keeps an undated view current and defaults to open positions', () => {
    const view = holdingsView()
    expect(view.as_of).toBeNull()
    expect(view.show_closed).toBe(false)
    expect(describeView(view)).toBe('Open positions · Latest')
    expect(isModified(view, { page: 'holdings' })).toBe(false)
    expect(isModified({ ...view, as_of: '2025-04-01' }, view)).toBe(true)
    expect(isModified({ ...view, show_closed: true }, view)).toBe(true)
  })

  it('detects a different sort or filter even when the page is unchanged', () => {
    const view = holdingsView({ page: 'holdings', sector: 'Materials', sort: 'weight' })
    expect(isModified(view, { sort: 'weight', page: 'holdings', sector: 'Materials' })).toBe(false)
    expect(isModified({ ...view, direction: 'descending' }, view)).toBe(true)
    expect(isModified({ ...view, sector: '' }, view)).toBe(true)
    expect(describeView(view)).toContain('Weight ascending')
  })

  it('compares hidden columns by selection and describes a daily sort', () => {
    const view = holdingsView({
      page: 'holdings',
      sort: 'day_change',
      hidden_columns: ['average_cost', 'sector'],
    })
    expect(isModified(view, { ...view, hidden_columns: ['sector', 'average_cost'] })).toBe(false)
    expect(isModified(view, { ...view, hidden_columns: ['sector', 'weight'] })).toBe(true)
    expect(isModified(view, { ...view, hidden_columns: [] })).toBe(true)
    expect(describeView(view)).toContain('Day change ascending · 2 hidden columns')
    expect(holdingsView({ page: 'holdings' }).hidden_columns).toEqual([])
  })

  it('restores trade filters and order for both a fresh page and a full CSV export', () => {
    const view: TradesView = {
      page: 'trades',
      ticker: 'BHP',
      side: 'SELL',
      date_from: '2025-01-01',
      date_to: '2025-03-31',
      sort: 'fees',
      direction: 'ascending',
    }
    const query = tradeQuery(view)
    expect(tradesView(query)).toEqual(view)
    const params =
      'ticker=BHP&side=SELL&date_from=2025-01-01&date_to=2025-03-31&sort=fees&order=asc'
    expect(tradeQueryString(query, { limit: 10, offset: 0 })).toBe(params + '&limit=10&offset=0')
    expect(tradeQueryString(query)).toBe(params)
  })

  it('keeps empty trade filters unset and uses newest first', () => {
    const initial = tradesView(tradeQuery())
    expect(tradeQueryString(tradeQuery(initial))).toBe('sort=trade_date&order=desc')
    expect(isModified(initial, { page: 'trades' })).toBe(false)
    expect(isModified({ ...initial, side: 'BUY' }, initial)).toBe(true)
    expect(describeView({ page: 'trades' })).toBe('All tickers · Buys and sells · Date descending')
  })

  it('restores trade value sorting in saved views and exports', () => {
    const view: TradesView = { ...tradesView(tradeQuery()), sort: 'gross', direction: 'descending' }
    const restored = tradesView(tradeQuery(view))
    expect(isModified(restored, view)).toBe(false)
    expect(describeView(restored)).toContain('Trade value descending')
    expect(tradeQueryString(tradeQuery(restored))).toBe('sort=gross&order=desc')
  })
})
