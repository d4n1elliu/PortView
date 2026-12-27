import { describe, expect, it } from 'vitest'

import type { Security, User } from '../../api/types'
import { pagesFor } from '../../routes'
import type { SavedView } from '../savedViews/api'
import { searchPortView } from './search'

const analyst: User = {
  name: 'Analyst',
  email: 'analyst@example.org',
  role: 'analyst',
  permissions: [],
  ai_enabled: false,
}
const operations: User = { ...analyst, role: 'operations', permissions: ['import_trades'] }
const bhp: Security = {
  id: 1,
  ticker: 'BHP',
  name: 'BHP Group Limited',
  sector: 'Materials',
  asset_class: 'Equity',
  currency: 'AUD',
}
const bank: Security = {
  ...bhp,
  id: 2,
  ticker: 'CBA',
  name: 'Commonwealth Bank of Australia',
  sector: 'Financials',
}
function paths(term: string, user = analyst, securities = [bank, bhp]) {
  return searchPortView(term, user, securities).results.map((item) => item.path)
}

describe('global search', () => {
  it('starts with useful links even before securities have loaded', () => {
    expect(paths('  ', analyst, [])).toEqual([
      '/securities',
      '/reports',
      '/statement',
      '/portfolio/alerts',
      '/notifications/preferences',
      '/account',
    ])
  })

  it('ranks exact ASX codes ahead of prefixes and company names', () => {
    const more = [
      { ...bank, ticker: 'AAA', name: 'BHP Index Fund' },
      { ...bank, ticker: 'BHPA', name: 'Example Mining' },
      bhp,
    ]
    expect(paths(' bhp ', analyst, more)).toEqual([
      '/securities/BHP',
      '/watchlist?ticker=BHP',
      '/securities/BHPA',
      '/securities/AAA',
    ])
    expect(paths('  BhP.AX  ')).toEqual(paths('BHP'))
    expect(paths('bh')).toEqual(['/securities/BHP'])
  })

  it('matches names, sectors and asset classes together across words', () => {
    expect(paths(' bank    common ')).toEqual(['/securities/CBA'])
    expect(paths('equity materials')).toEqual(['/securities/BHP'])
    expect(paths('financials')).toEqual(['/securities/CBA'])
    expect(paths('BHP.AX materials')).toEqual(['/securities/BHP'])
    expect(paths('nothing like that')).toEqual([])
  })

  it('offers a prefilled trade only for an exact symbol and only with permission', () => {
    expect(paths('BHP.AX', operations)).toContain('/trades?record=BHP')
    expect(paths('BHP', { ...operations, permissions: [] })).not.toContain('/trades?record=BHP')
    expect(paths('commonwealth', operations)).toEqual(['/securities/CBA'])
    expect(paths('A&B', operations, [{ ...bank, ticker: 'A&B' }])).toEqual([
      '/securities/A%26B',
      '/watchlist?ticker=A%26B',
      '/trades?record=A%26B',
    ])
    expect(paths('https://example.org')).toEqual([])
  })

  it('finds all the signed-in navigation pages and keeps AI pages behind their feature flag', () => {
    const enabled = { ...analyst, ai_enabled: true }
    for (const page of pagesFor(enabled)) {
      expect(paths(page.label, enabled)[0]).toBe(page.path)
    }
    expect(paths('assistant')).toEqual([])
    expect(paths('research')).toEqual([])
    expect(paths('document')).toEqual([])
  })

  it.each([
    ['dividends', '/income'],
    ['dividend csv', '/income'],
    ['payment import history', '/income'],
    ['passkeys', '/account'],
    ['rebalance', '/allocation'],
    ['returns', '/dashboard'],
    ['drawdown', '/dashboard#drawdown'],
    ['data quality', '/portfolio/data-quality'],
    ['cash shortfall', '/portfolio/data-quality'],
    ['stale prices', '/portfolio/data-quality'],
    ['report', '/reports'],
    ['notification settings', '/notifications/preferences'],
    ['price alerts', '/watchlist/alerts'],
    ['broker', '/statement'],
    ['closed', '/holdings?closed=1'],
    ['audit', '/trades#audit'],
    ['delivery history', '/reports?view=history'],
  ])('finds %s using its page or topic', (term, path) => {
    expect(paths(term)[0]).toBe(path)
  })

  it('limits broad results, counts all matches and keeps the exact ticker first', () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ ...bhp, ticker: 'BHP' + i }))
    const { results, total } = searchPortView('BHP', analyst, [...rows, bhp])
    expect(total).toBe(32)
    expect(results).toHaveLength(12)
    expect(results[0].path).toBe('/securities/BHP')
  })

  it('keeps ticker actions first and links to saved views by ID without filter text', () => {
    const view: SavedView = {
      id: '5137f071-abf2-44e0-8a4c-b3c196037e32',
      name: 'BHP',
      revision: 1,
      settings: { page: 'holdings', search: 'Private filter' },
    }
    const lookup = (query: string) => searchPortView(query, analyst, [bhp], [view]).results
    expect(lookup('BHP.AX').map((result) => result.kind)).toEqual(['security', 'action', 'view'])
    expect(lookup('holdings saved views')).toEqual([
      {
        kind: 'view',
        label: 'BHP',
        detail: 'Holdings · Saved view',
        path: '/holdings?view=' + view.id,
      },
    ])
    expect(lookup('private filter')).toEqual([])
  })
})
