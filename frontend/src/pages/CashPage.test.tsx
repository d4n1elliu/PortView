// @vitest-environment jsdom

import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import { AuthContext } from '../lib/auth'
import type { User } from '../api/types'
import type { CashEntry, CashPage as CashPageData } from '../features/cash/api'
import CashPage from './CashPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const transfer: CashEntry = {
  id: 3,
  import_batch_id: null,
  kind: 'deposit',
  currency: 'AUD',
  amount: '100.00',
  balance: '100.00',
  recorded_by: 'Operator',
  effective_date: '2026-02-01',
  reference: 'Funding',
}
const totals = {
  currency: 'AUD',
  balance: '80.00',
  deposits: '100.00',
  withdrawals: '0.00',
  trade_cash: '-20.00',
  income: '0.00',
  oversold: false,
  first_shortfall_on: null,
}
const page: CashPageData = {
  balances: [totals],
  as_of: '2026-02-02',
  currencies: ['AUD', 'USD'],
  limit: 25,
  offset: 0,
  total: 2,
  items: [
    {
      ...transfer,
      kind: 'buy',
      amount: '-20.00',
      balance: '80.00',
      reference: 'BHP',
      recorded_by: null,
    },
    transfer,
  ],
}

function renderCash(operations = true, result = page, path = '/cash') {
  const user: User = {
    name: 'Test',
    email: 'user@example.com',
    role: operations ? 'operations' : 'analyst',
    permissions: operations ? ['import_trades'] : [],
    ai_enabled: false,
  }
  const post = vi.fn(async (url: string, body: unknown) =>
    url.endsWith('/void')
      ? new Response(null, { status: 204 })
      : Response.json(body, { status: 201 }),
  )
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'POST') return post(url, JSON.parse(String(init.body)))
    return Response.json(result)
  })
  vi.stubGlobal('fetch', fetch)
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext
        value={{
          state: { status: 'signedIn', user },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <CashPage />
      </AuthContext>
    </MemoryRouter>,
  )
  return { post, fetch }
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

it('shows cash and its sources but hides writes from analysts', async () => {
  renderCash(false)
  expect(await screen.findByText('AUD cash balance')).toBeTruthy()
  expect(screen.getByText('BHP').getAttribute('href')).toBe('/securities/BHP')
  expect(screen.getByText('Funding')).toBeTruthy()
  expect(screen.queryByText('Record transfer')).toBeNull()
  expect(screen.queryByText('Void')).toBeNull()
})

it('retains a rejected withdrawal and refreshes the selected currency on save', async () => {
  const { post, fetch } = renderCash()
  post.mockResolvedValueOnce(Response.json({ detail: 'Insufficient cash.' }, { status: 409 }))
  await screen.findByText('Cash activity')
  fireEvent.click(screen.getByText('Record transfer'))
  fill('Transfer type', 'withdrawal')
  fill('Transfer currency', 'USD')
  fill('Amount', '123.45')
  fill('Reference (optional)', 'External')
  fireEvent.click(screen.getByText('Save transfer'))
  expect(await screen.findByText('Insufficient cash.')).toBeTruthy()
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cash$/), {
    kind: 'withdrawal',
    currency: 'USD',
    effective_date: '2026-02-02',
    amount: '123.45',
    reference: 'External',
  })
  fill('Amount', '10')
  fireEvent.click(screen.getByText('Save transfer'))
  expect(await screen.findByText('Transfer recorded.')).toBeTruthy()
  await waitFor(() => expect(fetch.mock.calls.at(-1)?.[0]).toContain('currency=USD'))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('preserves the cents of a large deposit without a reference', async () => {
  const { post } = renderCash()
  await screen.findByText('Cash activity')
  fireEvent.click(screen.getByText('Record transfer'))
  fill('Amount', '900719925474099.91')
  fireEvent.click(screen.getByText('Save transfer'))
  expect(await screen.findByText('Transfer recorded.')).toBeTruthy()
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cash$/), {
    kind: 'deposit',
    currency: 'AUD',
    effective_date: '2026-02-02',
    amount: '900719925474099.91',
    reference: '',
  })
})

it('offers a reasoned void only for manual transfers', async () => {
  const { post } = renderCash()
  fireEvent.click(await screen.findByRole('button', { name: 'Void deposit 3' }))
  expect(screen.getAllByText('Void')).toHaveLength(1)
  fill('Reason for change', '  ')
  fireEvent.click(screen.getByText('Confirm void'))
  expect(post).not.toHaveBeenCalled()
  fill('Reason for change', 'Wrong date')
  fireEvent.click(screen.getByText('Confirm void'))
  expect(await screen.findByText(/Transfer voided/)).toBeTruthy()
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cash\/3\/void$/), {
    reason: 'Wrong date',
  })
})

it('resets pagination and keeps historical views read-only', async () => {
  const { fetch } = renderCash(true, { ...page, total: 27 })
  fireEvent.click(await screen.findByText('Next'))
  await screen.findByText('Cash activity')
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('offset=25')
  fireEvent.click(screen.getByLabelText('Transfers only'))
  await screen.findByText(/Balances include all activity/)
  fill('As of', '2026-02-01')
  await screen.findByText('Cash activity')
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('offset=0&as_of=2026-02-01&transfers_only=true')
  expect(screen.queryByText('Record transfer')).toBeNull()
  expect(screen.queryByText('Void')).toBeNull()
  fireEvent.click(screen.getByText('Clear filters'))
  expect(await screen.findByText('Record transfer')).toBeTruthy()
})

it('supports the first deposit before any trade', async () => {
  renderCash(true, { ...page, total: 0, balances: [], items: [] })
  expect(await screen.findByText(/No cash activity yet/)).toBeTruthy()
  fireEvent.click(screen.getByText('Record transfer'))
  fill('Amount', '100')
  fireEvent.click(screen.getByText('Save transfer'))
  expect(await screen.findByText('Transfer recorded.')).toBeTruthy()
})

it('keeps an unknown currency visible and allows clearing it before recording transfers', async () => {
  renderCash(true, { ...page, items: [], total: 0 }, '/cash?currency=ZZZ')
  await screen.findByText('ZZZ (unavailable)')
  expect(screen.queryByText('Record transfer')).toBeNull()
  fireEvent.click(screen.getByText('Clear filters'))
  expect(await screen.findByText('Record transfer')).toBeTruthy()
})

it('opens a cash alert in its currency and clears the filter', async () => {
  const { fetch } = renderCash(false, page, '/cash?currency=AUD')
  await screen.findByText('AUD cash balance')
  expect(fetch.mock.calls[0][0]).toContain('currency=AUD')
  fireEvent.click(screen.getByText('Clear filters'))
  await waitFor(() => expect(fetch.mock.calls.at(-1)?.[0]).not.toContain('currency='))
  expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveProperty('value', '')
})
