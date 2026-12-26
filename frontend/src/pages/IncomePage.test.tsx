// @vitest-environment jsdom

import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import { AuthContext } from '../lib/auth'
import type { IncomeReport } from '../api/income'
import type { User } from '../api/types'
import IncomePage from './IncomePage'

const chart = vi.hoisted(() => vi.fn())
vi.mock('../components/Chart', () => ({
  default: ({ label, option }: { label: string; option: unknown }) => {
    chart(option)
    return <div role="img" aria-label={label} />
  },
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const report: IncomeReport = {
  as_of: '2026-02-15',
  previous_as_of: '2025-02-15',
  years: [2026, 2025],
  currencies: [
    {
      currency: 'AUD',
      dividends: '30',
      distributions: '5',
      total: '35',
      previous_total: '25',
      change: '10',
      change_fraction: '0.4',
      months: [
        { month: 1, dividends: '0', distributions: '0', total: '0', previous_total: '25' },
        { month: 2, dividends: '30', distributions: '5', total: '35', previous_total: '0' },
      ],
      holdings: [
        {
          ticker: 'BHP',
          sector: 'Materials',
          share: '0.857143',
          total: '30',
          trailing_income: '42.50',
          yield_on_cost: '0.0425',
          yield_status: 'available',
        },
        {
          ticker: 'AAA',
          sector: 'Materials',
          share: '0.142857',
          total: '5',
          trailing_income: '5',
          yield_on_cost: null,
          yield_status: 'closed',
        },
      ],
      sectors: [{ sector: 'Materials', share: '1', total: '35' }],
    },
  ],
}

function renderIncome(operations: boolean, analytics = () => Response.json(report)) {
  const user: User = {
    name: 'Test',
    email: 'user@example.com',
    role: operations ? 'operations' : 'analyst',
    permissions: operations ? ['import_trades'] : [],
    ai_enabled: false,
  }
  const item = {
    id: 1,
    ticker: 'BHP',
    amount: '35.90',
    currency: 'AUD',
    kind: 'dividend',
    paid_on: '2026-03-15',
    recorded_by: 'Operations',
  }
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/securities')) return Response.json([{ ticker: 'BHP', currency: 'AUD' }])
    if (url.includes('/income/analytics')) return analytics()
    if (init.method === 'POST') return Response.json({ ...item, ...JSON.parse(String(init.body)) })
    const filtered = url.includes('year=2025')
    return Response.json({
      years: [2026, 2025],
      limit: 25,
      total: filtered ? 0 : 1,
      offset: 0,
      items: filtered ? [] : [item],
      totals: filtered
        ? []
        : [{ currency: 'AUD', dividends: '35.90', distributions: '0', total: '35.90' }],
    })
  })
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('matchMedia', () => new EventTarget())
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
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
        <IncomePage />
      </AuthContext>
    </MemoryRouter>,
  )
  return fetch
}

it('shows payments and filter totals without write controls for analysts', async () => {
  const fetch = renderIncome(false)
  expect(await screen.findByText('Total income (AUD)')).toBeTruthy()
  expect(screen.getByText('AUD $35.90')).toBeTruthy()
  expect(screen.queryByText('Record income')).toBeNull()
  expect(screen.queryByText('Void')).toBeNull()
  fireEvent.change(screen.getByLabelText('Calendar year'), { target: { value: '2025' } })
  expect(await screen.findByText('No payments match these filters.')).toBeTruthy()
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('year=2025')
  expect(screen.queryByText('Total income (AUD)')).toBeNull()
  fireEvent.click(screen.getByText('Clear filters'))
  expect(await screen.findByText('Total income (AUD)')).toBeTruthy()
})

it('offers recording and voiding to Operations', async () => {
  renderIncome(true)
  expect(await screen.findByRole('button', { name: 'Void BHP payment 1' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Record income' }).hasAttribute('disabled')).toBe(false)
})

async function openAnalytics() {
  await screen.findByText('Payment history')
  fireEvent.click(screen.getByRole('button', { name: 'Analytics' }))
}

it('compares monthly and annual income and switches between holdings and sectors', async () => {
  const fetch = renderIncome(false)
  await openAnalytics()
  await screen.findByRole('img', { name: 'Monthly net income in AUD for 2026 and 2025' })
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/\/income\/analytics$/)
  expect(chart.mock.lastCall?.[0].series).toMatchObject([
    { name: '2026', data: [0, 35] },
    { name: '2025', data: [25, 0] },
  ])
  expect(screen.getByText('+$10.00')).toBeTruthy()
  expect(screen.getByText('+40.0%')).toBeTruthy()
  expect(screen.getByText('4.25%')).toBeTruthy()
  expect(screen.getByText('Closed')).toBeTruthy()
  expect(screen.getByText('85.7%')).toBeTruthy()
  expect(screen.queryByText('Record income')).toBeNull()
  fireEvent.click(screen.getByText('Monthly figures'))
  expect(screen.getByRole('row', { name: /Feb .*30\.00 .*5\.00 .*35\.00 .*0\.00/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Sector' }))
  expect(screen.getByText('Materials')).toBeTruthy()
  expect(screen.getByText('100.0%')).toBeTruthy()
  expect(screen.queryByText('4.25%')).toBeNull()
  expect(fetch.mock.calls.filter(([url]) => url.includes('/analytics'))).toHaveLength(1)
})

it('keeps currencies separate and suppresses percentage change without prior income', async () => {
  const usd = {
    ...report.currencies[0],
    currency: 'USD',
    previous_total: '0',
    change: '35',
    change_fraction: null,
    months: report.currencies[0].months.map((row) => ({ ...row, previous_total: '0' })),
  }
  renderIncome(false, () => Response.json({ ...report, currencies: [...report.currencies, usd] }))
  await openAnalytics()
  fireEvent.change(await screen.findByLabelText('Income currency'), { target: { value: 'USD' } })
  expect(screen.getByRole('img', { name: /USD/ })).toBeTruthy()
  expect(screen.queryByText('+40.0%')).toBeNull()
  expect(screen.getByText('No recorded income in the prior period')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'BHP' } })
  expect(await screen.findByRole('img', { name: /USD/ })).toBeTruthy()
})

it('passes ticker and year filters through both views and can recover from an analytics error', async () => {
  const analytics = vi
    .fn(() => Response.json({ ...report, currencies: [] }))
    .mockReturnValueOnce(Response.json({ detail: 'Income unavailable' }, { status: 503 }))
  const fetch = renderIncome(false, analytics)
  await openAnalytics()
  await screen.findByText('Income unavailable')
  fireEvent.click(screen.getByText('Try again'))
  await screen.findByText(/No payments recorded for these dates/)
  fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'BHP' } })
  await screen.findByText(/No payments recorded for these dates/)
  fireEvent.change(screen.getByLabelText('Calendar year'), { target: { value: '2025' } })
  await screen.findByText(/No payments recorded for these dates/)
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/\/income\/analytics\?ticker=BHP&year=2025$/)
  fireEvent.click(screen.getByRole('button', { name: 'Payments' }))
  await screen.findByText('No payments match these filters.')
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('/income?ticker=BHP&year=2025&limit=25&offset=0')
})

it('refreshes analytics for the payment year after recording income', async () => {
  const fetch = renderIncome(true)
  await openAnalytics()
  await screen.findByText('Monthly income')
  fireEvent.click(screen.getByText('Record income'))
  fireEvent.change(screen.getByLabelText('Security'), { target: { value: 'BHP' } })
  fireEvent.change(screen.getByLabelText('Payment date'), { target: { value: '2025-12-01' } })
  fireEvent.change(screen.getByLabelText('Net cash received (AUD)'), { target: { value: '12.50' } })
  fireEvent.click(screen.getByText('Save payment'))
  await screen.findByText('Payment recorded.')
  await screen.findByText('Monthly income')
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/\/income\/analytics\?year=2025$/)
})
