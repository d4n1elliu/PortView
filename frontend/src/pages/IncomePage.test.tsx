// @vitest-environment jsdom

import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import type { components } from '../api/generated/schema'
import type { User } from '../api/types'
import type { IncomeReport } from '../features/income/api'
import { AuthContext } from '../lib/auth'
import { saveFile } from '../lib/download'
import IncomePage from './IncomePage'

vi.mock('../lib/download', () => ({ saveFile: vi.fn() }))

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
    permissions: operations ? ['import_trades', 'export_ledgers'] : [],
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
    if (url.endsWith('/securities'))
      return Response.json([
        { ticker: 'BHP', currency: 'AUD' },
        { ticker: 'INTL', currency: 'USD' },
      ])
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
  expect(screen.queryByText('Import CSV')).toBeNull()
  expect(screen.queryByText('Export CSV')).toBeNull()
  fireEvent.change(screen.getByLabelText('Calendar year'), { target: { value: '2025' } })
  expect(await screen.findByText('No payments match these filters.')).toBeTruthy()
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('year=2025')
  expect(screen.queryByText('Total income (AUD)')).toBeNull()
  fireEvent.click(screen.getByText('Clear filters'))
  expect(await screen.findByText('Total income (AUD)')).toBeTruthy()
})

it('exports all pages and keeps the dialog open after failed or invalid downloads', async () => {
  const fetch = renderIncome(true, { total: 26 })
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
  await screen.findByRole('button', { name: 'Void BHP payment 26' })
  fireEvent.click(screen.getByText('Export CSV'))
  const dialog = within(screen.getByRole('dialog', { name: 'Export income payments' }))
  const download = dialog.getByText('Download CSV')
  fetch.mockResolvedValueOnce(Response.json({ detail: 'Access denied.' }, { status: 403 }))
  fireEvent.click(download)
  await dialog.findByText('Access denied.')
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/\/income\/export$/)
  fetch.mockResolvedValueOnce(new Response('Not CSV', { headers: { 'Content-Type': 'text/html' } }))
  fireEvent.click(download)
  await dialog.findByText(/Could not download/)
  expect(saveFile).not.toHaveBeenCalled()
  fireEvent.change(dialog.getByLabelText('Ticker'), { target: { value: 'INTL' } })
  fireEvent.change(dialog.getByLabelText('Currency'), { target: { value: 'AUD' } })
  expect(dialog.getByRole('alert').textContent).toMatch(/INTL pays income in USD/)
  expect(download).toHaveProperty('disabled', true)
  fireEvent.change(dialog.getByLabelText('Currency'), { target: { value: 'USD' } })
  fetch.mockResolvedValueOnce(
    new Response('dividend', { headers: { 'Content-Type': 'text/csv; charset=utf-8' } }),
  )
  fireEvent.click(download)
  expect(dialog.getByText('Preparing CSV…')).toHaveProperty('disabled', true)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/\/income\/export\?currency=USD&ticker=INTL$/)
  expect(saveFile).toHaveBeenCalledWith(expect.any(Blob), 'portview-income-payments.csv')
  expect(screen.getByLabelText('Ticker')).toHaveProperty('value', '')
  expect(screen.getByRole('button', { name: 'Void BHP payment 26' })).toBeTruthy()
})

it('uses the displayed analytics period and currency only while in Analytics', async () => {
  const usd = { ...report.currencies[0], currency: 'USD' }
  renderIncome(true, {
    analytics: () => Response.json({ ...report, currencies: [...report.currencies, usd] }),
  })
  await openAnalytics()
  const currency = await screen.findByLabelText('Income currency')
  fireEvent.click(screen.getByText('Export CSV'))
  const initial = within(screen.getByRole('dialog'))
  expect(initial.getByLabelText('From (optional)')).toHaveProperty('value', '2026-01-01')
  expect(initial.getByLabelText('To')).toHaveProperty('value', report.as_of)
  expect(initial.getByLabelText('Currency')).toHaveProperty('value', 'AUD')
  fireEvent.click(initial.getByText('Cancel'))
  fireEvent.change(currency, { target: { value: 'USD' } })
  fireEvent.click(screen.getByText('Export CSV'))
  expect(within(screen.getByRole('dialog')).getByLabelText('Currency')).toHaveProperty(
    'value',
    'USD',
  )
  fireEvent.click(screen.getByText('Cancel'))
  fireEvent.click(screen.getByRole('button', { name: 'Payments' }))
  await screen.findByText('Payment history')
  fireEvent.click(screen.getByText('Export CSV'))
  expect(within(screen.getByRole('dialog')).getByLabelText('Currency')).toHaveProperty('value', '')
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

const dividend = {
  ticker: 'BHP',
  paid_on: '2025-03-05',
  kind: 'dividend',
  amount: '12.30',
  currency: 'AUD',
} as const

const preview: components['schemas']['IncomePreview'] = {
  review: 'reviewed-income',
  rows: [
    { row_number: 2, payment: dividend, saved_id: null, repeats_row: null },
    { row_number: 3, payment: dividend, saved_id: null, repeats_row: 2 },
    {
      row_number: 4,
      payment: {
        ...dividend,
        ticker: 'ABC',
        kind: 'distribution',
        currency: 'USD',
        amount: '6.20',
      },
      saved_id: null,
      repeats_row: null,
    },
  ],
  totals: [
    { currency: 'AUD', dividends: '12.30', distributions: '0.00', total: '12.30' },
    { currency: 'USD', dividends: '0.00', distributions: '6.20', total: '6.20' },
  ],
}

function selectIncomeFile() {
  const file = new File(['statement'], 'income.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('Income CSV file'), { target: { files: [file] } })
  fireEvent.click(screen.getByText('Preview payments'))
  return file
}

it('reviews new income by currency and returns to unfiltered payments after confirmation', async () => {
  const fetch = renderIncome(true)
  await openAnalytics()
  await screen.findByRole('img')
  fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'BHP' } })
  await screen.findByRole('img')
  const previous = fetch.getMockImplementation()!
  fetch.mockImplementation((url, init) => {
    if (url.endsWith('/portfolio/data-quality'))
      return Promise.resolve(Response.json({ issues: [] }))
    return previous(url, init)
  })
  fetch
    .mockResolvedValueOnce(Response.json(preview))
    .mockResolvedValueOnce(Response.json({ imported: 2 }))
  fireEvent.click(screen.getByText('Import CSV'))
  const file = selectIncomeFile()
  await screen.findByText('AUD income to add')
  expect(screen.getByText('USD income to add')).toBeTruthy()
  expect(within(screen.getByRole('dialog')).getAllByText('Net income')).toHaveLength(2)
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/\/income\/import\/preview$/)
  expect(fetch.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1)
  fireEvent.click(screen.getByLabelText('Show duplicates only'))
  expect(screen.getByText('Same as row 2')).toBeTruthy()
  expect(screen.queryByText('Row 4')).toBeNull()
  fireEvent.click(screen.getByText('Confirm import (2)'))
  await screen.findByText('Imported 2 payments from income.csv. Skipped 1 duplicate.')
  await screen.findByText('No cash issues found.')
  await screen.findByText('Payment history')
  expect(screen.getByLabelText('Ticker')).toHaveProperty('value', '')
  expect(screen.getByLabelText('Calendar year')).toHaveProperty('value', '')
  const post = fetch.mock.calls.find(([url]) => url.endsWith('/income/import'))
  const body = post?.[1]?.body as FormData
  expect(body.get('file')).toBe(file)
  expect(body.get('review')).toBe(preview.review)
})

it('blocks invalid and already saved income and discards a stale preview', async () => {
  const fetch = renderIncome(true)
  await screen.findByText('Payment history')
  const errors = [{ row: 3, column: 'ticker', message: 'Record a purchase first.' }]
  fetch
    .mockResolvedValueOnce(Response.json({ detail: 'Nothing saved.', errors }, { status: 422 }))
    .mockResolvedValueOnce(
      Response.json({ ...preview, totals: [], rows: [{ ...preview.rows[0], saved_id: 42 }] }),
    )
    .mockResolvedValueOnce(Response.json(preview))
    .mockResolvedValueOnce(Response.json({ detail: 'Review the file again.' }, { status: 409 }))
  fireEvent.click(screen.getByText('Import CSV'))
  selectIncomeFile()
  await screen.findByText('Row 3, ticker · Record a purchase first.')
  expect(screen.queryByText(/Confirm import/)).toBeNull()
  selectIncomeFile()
  await screen.findByText(/Every payment matches/)
  expect(screen.getByText('Saved #42')).toBeTruthy()
  expect(screen.queryByText(/Confirm import/)).toBeNull()
  fireEvent.click(screen.getByText('Change file'))
  selectIncomeFile()
  fireEvent.click(await screen.findByText('Confirm import (2)'))
  await screen.findByText('Review the file again.')
  expect(screen.getByText('Preview payments')).toHaveProperty('disabled', true)
  expect(screen.queryByText(/Confirm import/)).toBeNull()
  expect(screen.queryByText(/Imported 2/)).toBeNull()
})

async function reviewBatch(operations: boolean) {
  const fetch = renderIncome(operations)
  await screen.findByText('Payment history')
  const batch = {
    id: 12,
    file_name: 'income.csv',
    row_count: 2,
    revision: 2,
    imported_by: 'Operator',
    created_at: '2025-04-01T09:30:00Z',
    rolled_back_at: null,
  }
  fetch
    .mockResolvedValueOnce(Response.json({ items: [batch], total: 1, limit: 10, offset: 0 }))
    .mockResolvedValueOnce(
      Response.json([
        { ...dividend, import_row: 2, voided_at: null },
        { ...dividend, import_row: 4, voided_at: '2025-04-02T09:30:00Z' },
      ]),
    )
  fireEvent.click(screen.getByText('Import history'))
  fireEvent.click(await screen.findByText('#12 · income.csv'))
  await screen.findByText('Voided')
  expect(fetch.mock.calls.at(-2)?.[0]).toMatch(/\/income\/imports\?limit=/)
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/\/income\/imports\/12\/payments$/)
  return fetch
}

it('lets analysts read income batches without rollback controls', async () => {
  await reviewBatch(false)
  expect(screen.getByText('Row 4')).toBeTruthy()
  expect(screen.queryByLabelText('Reason for change')).toBeNull()
  expect(screen.queryByText('Confirm rollback')).toBeNull()
})

it('retains the reason when removing income would leave a cash shortfall', async () => {
  const fetch = await reviewBatch(true)
  expect(screen.getByText(/removes 1 active payment/)).toBeTruthy()
  fetch.mockResolvedValueOnce(
    Response.json({ detail: 'Check later withdrawals.' }, { status: 409 }),
  )
  fireEvent.change(screen.getByLabelText('Reason for change'), { target: { value: 'Wrong file' } })
  fireEvent.click(screen.getByText('Confirm rollback'))
  await screen.findByText('Check later withdrawals.')
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/\/income\/imports\/12\/rollback$/)
  expect(JSON.parse(String(fetch.mock.calls.at(-1)?.[1].body))).toEqual({
    revision: 2,
    reason: 'Wrong file',
  })
  expect(screen.getByLabelText('Reason for change')).toHaveProperty('value', 'Wrong file')
  expect(screen.queryByText(/Rolled back income import/)).toBeNull()
})
