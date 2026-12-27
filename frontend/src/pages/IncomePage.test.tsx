// @vitest-environment jsdom

import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import type { User } from '../api/types'
import type { IncomeReport } from '../features/income/api'
import { AuthContext } from '../lib/auth'
import IncomePage from './IncomePage'

const chart = vi.hoisted(() => vi.fn())
vi.mock('../components/ui/Chart', () => ({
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

function renderIncome(
  operations: boolean,
  {
    analytics = () => Response.json(report),
    total = 1,
  }: { analytics?: () => Response; total?: number } = {},
) {
  const user: User = {
    name: 'Test',
    email: 'user@example.com',
    role: operations ? 'operations' : 'analyst',
    permissions: operations ? ['import_trades'] : [],
    ai_enabled: false,
  }
  const item = {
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
    if (url.endsWith('/void')) {
      total -= 1
      return new Response(null, { status: 204 })
    }
    if (init.method === 'POST') {
      return Response.json(
        { ...item, id: total + 1, ...JSON.parse(String(init.body)) },
        { status: 201 },
      )
    }
    const filtered = url.includes('year=2025') || total === 0
    const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset'))
    return Response.json({
      years: [2026, 2025],
      limit: 25,
      total: filtered ? 0 : total,
      offset,
      items: filtered ? [] : [{ ...item, id: offset + 1 }],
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

it('requires a reason to void a payment and reloads the payment history', async () => {
  const fetch = renderIncome(true)
  fireEvent.click(await screen.findByRole('button', { name: 'Void BHP payment 1' }))
  const reason = screen.getByLabelText('Reason for change')
  fireEvent.change(reason, { target: { value: '  ' } })
  fireEvent.click(screen.getByText('Confirm void'))
  expect(screen.getByText('Enter a reason for this change.')).toBeTruthy()
  expect(fetch.mock.calls.some(([url]) => url.endsWith('/void'))).toBe(false)

  fireEvent.change(reason, { target: { value: 'Duplicate payment' } })
  fireEvent.click(screen.getByText('Confirm void'))
  await screen.findByText('No income recorded yet.')
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/\/income\/1\/void$/),
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ reason: 'Duplicate payment' }),
    }),
  )
  expect(screen.getByText(/Payment voided/)).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('link', { name: 'audit history' }).getAttribute('href')).toBe(
    '/trades#audit',
  )
})

it('returns to the first page of payment history when the ticker changes', async () => {
  const fetch = renderIncome(true, { total: 26 })
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
  await screen.findByRole('button', { name: 'Void BHP payment 26' })
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('offset=25')
  fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'BHP' } })
  await screen.findByRole('button', { name: 'Void BHP payment 1' })
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('ticker=BHP&limit=25&offset=0')
  expect(screen.getByRole('button', { name: 'Previous' })).toHaveProperty('disabled', true)
})

it('prefills the selected ticker and clears the filters after recording a distribution', async () => {
  const fetch = renderIncome(true)
  await screen.findByRole('option', { name: 'BHP' })
  fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'BHP' } })
  await screen.findByText('Payment history')
  fireEvent.click(screen.getByRole('button', { name: 'Record income' }))
  expect(screen.getByLabelText('Security')).toHaveProperty('value', 'BHP')
  fireEvent.change(screen.getByLabelText('Payment type'), { target: { value: 'distribution' } })
  fireEvent.change(screen.getByLabelText('Payment date'), { target: { value: '2025-12-01' } })
  fireEvent.change(screen.getByLabelText('Net cash received (AUD)'), { target: { value: '12.50' } })
  fireEvent.click(screen.getByText('Save payment'))
  await screen.findByText('Payment recorded.')
  await screen.findByText('Payment history')
  const post = fetch.mock.calls.find(([, init]) => init.method === 'POST')
  expect(post?.[0]).toMatch(/\/income$/)
  expect(JSON.parse(String(post?.[1].body))).toEqual({
    ticker: 'BHP',
    kind: 'distribution',
    paid_on: '2025-12-01',
    amount: '12.50',
  })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByLabelText('Ticker')).toHaveProperty('value', '')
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
  renderIncome(false, {
    analytics: () => Response.json({ ...report, currencies: [...report.currencies, usd] }),
  })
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
  const fetch = renderIncome(false, { analytics })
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
