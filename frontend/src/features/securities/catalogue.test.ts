import { describe, expect, it } from 'vitest'

import type { CatalogueEntry } from '../../api/securities'
import { PAGE_SIZE } from '../../config'
import { catalogueResults, catalogueSearch, readCatalogue } from './catalogue'

function entry(ticker: string, fields: Partial<CatalogueEntry> = {}): CatalogueEntry {
  return {
    id: 1,
    ticker,
    name: ticker + ' Limited',
    sector: 'Materials',
    asset_class: 'Equity',
    currency: 'AUD',
    revision: 1,
    price_date: '2026-02-02',
    close: '42.50',
    price_status: 'current',
    benchmark: false,
    archived_at: null,
    ...fields,
  }
}

const entries = [
  entry('ABC', { archived_at: '2026-01-01T00:00:00Z' }),
  entry('BHP', { name: 'BHP Group' }),
  entry('CBA', { sector: 'Financials' }),
  entry('RIO', { price_status: 'stale', price_date: '2026-01-01' }),
  entry('VAS', {
    asset_class: 'ETF',
    sector: 'Diversified',
    close: null,
    price_status: 'missing',
    price_date: null,
  }),
]

describe('catalogue results', () => {
  it('excludes archived prices from coverage and keeps both kinds of price gap reviewable', () => {
    const result = catalogueResults(entries, readCatalogue('?status=review'))
    expect(result.counts).toEqual({ active: 4, current: 2, stale: 1, missing: 1, archived: 1 })
    expect(result.rows.map((row) => row.ticker)).toEqual(['RIO', 'VAS'])
    expect(catalogueResults(entries, readCatalogue('?status=archived')).rows).toEqual([entries[0]])
  })

  it('applies search and exact filters before calculating coverage, independent of the selected view', () => {
    const view = readCatalogue('?sector=Materials&asset_class=Equity&status=current')
    const result = catalogueResults(entries, view)
    expect(result.counts).toEqual({ active: 2, current: 1, stale: 1, missing: 0, archived: 1 })
    expect(result.rows).toEqual([entries[1]])
    expect(catalogueResults(entries, { ...view, q: ' bhp.aX ' }).counts.active).toBe(1)
    expect(catalogueResults(entries, { ...view, q: 'group' }).rows).toEqual([entries[1]])
    expect(catalogueResults(entries, { ...view, asset_class: 'ETF' }).total).toBe(0)
  })

  it('sorts numeric closes before paging, keeps missing values last and clamps an outdated page', () => {
    const many = Array.from({ length: PAGE_SIZE + 1 }, (_, i) =>
      entry('ASX' + i, { close: String(i + 1) }),
    )
    many.push(entries[4])
    const view = readCatalogue('?sort=close&order=desc&page=99')
    const last = catalogueResults(many, view)
    expect(last.page).toBe(2)
    expect(last.offset).toBe(PAGE_SIZE)
    expect(last.rows.map((row) => row.close)).toEqual(['1', null])
    const first = catalogueResults(many, { ...view, page: 1 })
    expect(first.rows[0].close).toBe(String(PAGE_SIZE + 1))
    expect(catalogueResults([], view)).toMatchObject({ page: 1, total: 0, rows: [], offset: 0 })
  })

  it('preserves the view through navigation and ignores unsupported query values', () => {
    const view = readCatalogue(
      '?q=ABC&sector=Real+Estate&asset_class=ETF&status=stale&sort=price_date&order=desc&page=2&layout=cards',
    )
    expect(readCatalogue(catalogueSearch(view))).toEqual(view)
    const invalid =
      '?sort=constructor&order=down&status=__proto__&page=-1&layout=other&next=//other'
    expect(catalogueSearch(readCatalogue(invalid))).toBe('')
    expect(readCatalogue('', 'BHP').q).toBe('BHP')
  })
})
