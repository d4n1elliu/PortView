// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import type { User } from '../../api/types'
import type { QualityIssue, QualityReport } from './api'
import DataQualityScreen from './DataQualityScreen'
import { reviewTarget, type Review } from './review'

const viewer: User = {
  name: 'Analyst',
  email: 'analyst@example.org',
  role: 'analyst',
  ai_enabled: false,
  permissions: [],
}
const operations: User = {
  ...viewer,
  role: 'operations',
  permissions: ['manage_securities', 'import_trades'],
}
const missing: QualityIssue = {
  kind: 'missing_price',
  ticker: 'VAS',
  name: 'Australian Shares',
  currency: 'AUD',
  price_date: null,
  quantity: '1',
}
const report: QualityReport = {
  as_of: '2026-12-28',
  currencies: ['AUD', 'USD'],
  trade_count: 37,
  open_positions: 2,
  issues: [
    {
      kind: 'cash_shortfall',
      currency: 'AUD',
      first_shortfall_on: '2026-01-14',
      first_balance: '-4250.00',
      lowest_on: '2026-01-19',
      lowest_balance: '-5290.20',
      current_balance: '1360.22',
    },
    { kind: 'missing_deposit', currency: 'USD', first_trade_on: '2026-02-01' },
    {
      kind: 'oversold',
      currency: 'AUD',
      ticker: 'BHP',
      trade_id: 127,
      day_trade_number: 2,
      trade_date: '2026-03-05',
      quantity: '60.000001',
      available: '60',
      excess: '0.000001',
      affected_sales: 2,
    },
    missing,
    {
      kind: 'stale_price',
      currency: 'USD',
      ticker: 'ABC',
      name: 'Example',
      quantity: '3.5',
      price_date: '2026-12-15',
    },
  ],
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function show(data = report, user = viewer, state?: Partial<Review>) {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(data))
  vi.stubGlobal('fetch', request)
  render(
    <MemoryRouter initialEntries={[{ pathname: '/portfolio/data-quality', state }]}>
      <DataQualityScreen user={user} />
    </MemoryRouter>,
  )
  return request
}

function select(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

it('shows historical evidence, keeps currencies separate and makes no writes', async () => {
  const request = show()
  await screen.findByText('5 issues to review')
  expect(screen.getByText('-$4,250.00').textContent).toContain('14 Jan 2026')
  expect(screen.getByText('-$5,290.20').textContent).toContain('19 Jan 2026')
  expect(screen.getByText('$1,360.22')).toBeTruthy()
  expect(screen.getByText(/First of 2 affected sales/)).toBeTruthy()
  expect(screen.getByText('0.000001')).toBeTruthy()
  expect(screen.getByText(/1 unit in AUD/)).toBeTruthy()
  expect(screen.queryByRole('link', { name: /in catalogue/ })).toBeNull()
  expect(screen.getByText(/Ask Operations to check the original funding/)).toBeTruthy()
  select('Cash 2')
  fireEvent.change(screen.getByLabelText('Filter by currency'), { target: { value: 'USD' } })
  expect(screen.queryByText('Cash shortfall')).toBeNull()
  expect(screen.getByRole('link', { name: 'Review USD cash' }).getAttribute('href')).toBe(
    '/cash?currency=USD',
  )
  select('Trades 0')
  expect(screen.getByText('No issues match these filters.')).toBeTruthy()
  expect(screen.queryByText(/No issues found/)).toBeNull()
  select('Show all issues')
  expect(screen.getByText('Cash shortfall')).toBeTruthy()
  expect(request).toHaveBeenCalledTimes(1)
  const [url, init] = request.mock.calls[0]
  expect(url).toMatch(/\/portfolio\/data-quality$/)
  expect(init?.method ?? 'GET').toBe('GET')
})

it('links Operations to the stored price and catalogue entry', async () => {
  show(report, operations, { category: 'Prices', currency: 'AUD' })
  await screen.findByText('Missing price')
  expect(screen.queryByText('Stale price')).toBeNull()
  expect(screen.getByRole('link', { name: 'View VAS prices' }).getAttribute('href')).toBe(
    '/securities/VAS',
  )
  expect(screen.getByRole('link', { name: 'Check VAS in catalogue' }).getAttribute('href')).toBe(
    '/securities',
  )
})

it('distinguishes an empty portfolio from successful checks', async () => {
  show({ ...report, issues: [], trade_count: 0, open_positions: 0, currencies: [] })
  expect((await screen.findByRole('link', { name: 'Open setup guide' })).getAttribute('href')).toBe(
    '/getting-started',
  )
  expect(screen.queryByText(/No issues found/)).toBeNull()
})

it('keeps a missing price under review if the next close is stale and clears it when current', async () => {
  const stale = { ...missing, kind: 'stale_price' as const, price_date: '2026-12-01' }
  const request = show({ ...report, issues: [stale] }, viewer, { reviewed: 'Prices:VAS' })
  await screen.findByText('Stale price')
  expect(screen.queryByText(/no longer flagged/)).toBeNull()
  request.mockResolvedValueOnce(Response.json({ ...report, issues: [] }))
  select('Recheck')
  expect(await screen.findByText(/no longer flagged/)).toBeTruthy()
  expect(screen.getByText('No issues found in these checks')).toBeTruthy()
  request.mockResolvedValueOnce(new Response(null, { status: 503 }))
  select('Recheck')
  expect((await screen.findByRole('alert')).textContent).toContain('Could not check')
  expect(screen.queryByText(/no longer flagged|No issues found/)).toBeNull()
})

it('shows a valid page when a recheck reduces the list', async () => {
  const issues = Array.from({ length: 11 }, (_, i) => ({ ...missing, ticker: 'ABC' + i }))
  const request = show({ ...report, issues })
  await screen.findByText('11 issues to review')
  select('Next')
  expect(document.activeElement?.textContent).toBe('Showing 11–11 of 11 matching issues')
  expect(screen.getByRole('link', { name: 'View ABC10 prices' })).toBeTruthy()
  request.mockResolvedValueOnce(Response.json({ ...report, issues: [missing] }))
  select('Recheck')
  await screen.findByText('1 issue to review')
  expect(screen.getByRole('link', { name: 'View VAS prices' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
})

it('returns to the same page of filtered issues and resets the page when filters change', async () => {
  const issues = Array.from({ length: 21 }, (_, i) => ({ ...missing, ticker: 'ABC' + i }))
  show({ ...report, issues }, viewer, { category: 'Prices', currency: 'AUD', offset: 10 })
  expect(await screen.findByText('Showing 11–20 of 21 matching issues')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'View ABC10 prices' })).toBeTruthy()
  select('All 21')
  expect(screen.getByText('Showing 1–10 of 21 matching issues')).toBeTruthy()
})

it('ignores invalid dates, ticker filters and trade offsets', () => {
  const fromQuality: Review = {
    category: 'All',
    currency: '',
    fromSetup: false,
    reviewed: 'Trades:BHP',
    offset: 0,
  }
  const target = reviewTarget({
    fromQuality,
    cashDate: '2025-02-29',
    catalogueTicker: '../test',
    trade: { ticker: 'BHP', date: '2025-01-30', id: 3, number: -1 },
  })
  expect(target.cashDate).toBeUndefined()
  expect(target.trade).toBeUndefined()
  expect(target.catalogueTicker).toBeUndefined()
})
