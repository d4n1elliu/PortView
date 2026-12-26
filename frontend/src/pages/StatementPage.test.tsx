// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import type { Statement } from '../api/statement'
import type { User } from '../api/types'
import { AuthContext } from '../lib/auth'
import { saveFile } from '../lib/download'
import StatementPage from './StatementPage'

vi.mock('../lib/download', () => ({ saveFile: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

const report: Statement = {
  date_from: '2026-01-01',
  date_to: '2026-01-15',
  market_date: '2026-01-15',
  currency: 'AUD',
  currencies: ['AUD', 'USD'],
  version: 'abc',
  opening: { as_of: '2025-12-31', cash: '100.00', holdings: '20.00', total: '120.00' },
  closing: { as_of: '2026-01-15', cash: '110.00', holdings: '24.00', total: '134.00' },
  deposits: '10.00',
  withdrawals: '2.00',
  purchases: '0.00',
  sales: '0.00',
  income: '2.00',
  pnl: '6.00',
  first_shortfall_on: null,
  has_history: true,
  positions: [
    {
      ticker: 'BHP',
      name: 'BHP Group',
      sector: 'Materials',
      opening: {
        quantity: '2',
        price: '10',
        price_date: '2025-12-31',
        price_status: 'current',
        value: '20.00',
      },
      closing: {
        quantity: '2',
        price: '12',
        price_date: '2026-01-15',
        price_status: 'current',
        value: '24.00',
      },
      trade_cash: '0.00',
      income: '2.00',
      pnl: '6.00',
      oversold: false,
    },
  ],
}

function renderPage(data = report, analyst = false) {
  const user: User = {
    name: 'Test',
    email: 'test@example.com',
    ai_enabled: false,
    role: analyst ? 'analyst' : 'operations',
    permissions: analyst ? [] : ['export_statements'],
  }
  const fetch = vi.fn<typeof window.fetch>().mockImplementation(async () => Response.json(data))
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter>
      <AuthContext
        value={{
          state: { status: 'signedIn', user },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <StatementPage />
      </AuthContext>
    </MemoryRouter>,
  )
  return fetch
}

const csv = 'Export positions CSV'
const printLabel = 'Print / Save PDF'

it('lets analysts print the breakdown without CSV permission', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  renderPage(report, true)
  await screen.findByRole('article', { name: 'Portfolio statement' })
  expect(screen.getByText('+$8.00')).toBeTruthy()
  expect(screen.getAllByText('+$6.00')).toHaveLength(2)
  expect(screen.getByText('2 units × $12.00')).toBeTruthy()
  expect(screen.queryByText(csv)).toBeNull()
  fireEvent.click(screen.getByText(printLabel))
  expect(print).toHaveBeenCalledOnce()
})

it('hides the previous report while editing and applies last month across the year boundary', async () => {
  const fetch = renderPage()
  await screen.findByText(csv)
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-16' } })
  expect(screen.getByText('Apply filters').hasAttribute('disabled')).toBe(true)
  expect(screen.queryByRole('article')).toBeNull()
  expect(screen.queryByText(printLabel)).toBeNull()
  expect(screen.queryByText(csv)).toBeNull()
  fireEvent.click(screen.getByText('Last month'))
  fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'USD' } })
  fetch.mockResolvedValueOnce(
    Response.json({
      ...report,
      date_from: '2025-12-01',
      date_to: '2025-12-31',
      currency: 'USD',
      has_history: false,
      positions: [],
    }),
  )
  fireEvent.click(screen.getByText('Apply filters'))
  await screen.findByText(/No USD activity/)
  expect(fetch.mock.calls[1][0]).toMatch(
    /statement\?date_from=2025-12-01&date_to=2025-12-31&currency=USD$/,
  )
  expect(screen.queryByText(printLabel)).toBeNull()
})

it('shows missing data and funding warnings without treating unknown amounts as zero', async () => {
  const position = report.positions[0]
  renderPage({
    ...report,
    pnl: null,
    first_shortfall_on: '2026-01-03',
    closing: { ...report.closing, cash: null, holdings: null, total: null },
    positions: [
      {
        ...position,
        pnl: null,
        opening: { ...position.opening, price_date: '2025-12-10', price_status: 'stale' },
        closing: {
          quantity: '2',
          price_date: null,
          price: null,
          price_status: 'missing',
          value: null,
        },
      },
    ],
  })
  await screen.findByText('Missing closing prices for BHP.')
  expect(screen.getByText('Stale opening prices for BHP.')).toBeTruthy()
  expect(screen.getByText(/Cash fell below zero on 03 Jan 2026/)).toBeTruthy()
  for (const label of ['Closing value', 'Period P&L']) {
    expect(screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent).toBe('—')
  }
})

it('prints a cash-only period without offering an empty CSV', async () => {
  renderPage({ ...report, positions: [] })
  await screen.findByText('No positions or investment activity for this period.')
  expect(screen.queryByText(csv)).toBeNull()
  expect(screen.getByText(printLabel)).toBeTruthy()
})

it('requires a fresh preview after an export conflict and saves the new version', async () => {
  const fetch = renderPage()
  await screen.findByText(csv)
  fetch.mockResolvedValueOnce(
    Response.json({ detail: 'Refresh the statement before exporting.' }, { status: 409 }),
  )
  fireEvent.click(screen.getByText(csv))
  await screen.findByText('Refresh the statement before exporting.')
  expect(saveFile).not.toHaveBeenCalled()
  fetch.mockResolvedValueOnce(Response.json({ ...report, version: 'def' }))
  fireEvent.click(screen.getByText('Refresh statement'))
  await screen.findByText(csv)
  fetch.mockResolvedValueOnce(new Response('ticker\r\nBHP'))
  fireEvent.click(screen.getByText(csv))
  await waitFor(() =>
    expect(saveFile).toHaveBeenCalledWith(
      expect.anything(),
      'portview-positions-AUD-2026-01-01-2026-01-15.csv',
    ),
  )
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(
    /positions\.csv\?date_from=2026-01-01&date_to=2026-01-15&currency=AUD&version=def$/,
  )
})
