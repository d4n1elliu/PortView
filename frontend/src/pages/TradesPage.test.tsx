// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { Trade, User } from '../api/types'
import { AuthContext } from '../lib/auth'
import TradesPage from './TradesPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const trade: Trade = {
  id: 7,
  revision: 2,
  voided_at: null,
  ticker: 'BHP',
  security_name: 'BHP Group',
  currency: 'AUD',
  trade_date: '2026-02-02',
  side: 'BUY',
  quantity: '10',
  price: '20',
  fees: '2.50',
  created_at: '2026-02-02T00:00:00Z',
}
const impact = {
  currency: 'AUD',
  gross: '200.00',
  cash_change: '-202.50',
  saved_matches: 0,
  review: 'first',
}

function show(operations = true, rows: Trade[] = [], path = '/trades') {
  const user: User = {
    name: 'Test',
    email: 'user@example.com',
    ai_enabled: false,
    role: operations ? 'operations' : 'analyst',
    permissions: operations ? ['import_trades'] : [],
  }
  const preview = vi.fn(async () => Response.json(impact))
  const save = vi.fn(async (_url: string, _body: unknown) => Response.json(trade, { status: 201 }))
  const list = vi.fn(() => rows)
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/securities'))
      return Response.json([{ ticker: 'BHP', name: 'BHP Group', currency: 'AUD' }])
    if (url.endsWith('/trades/preview')) return preview()
    if (init.method === 'POST') return save(url, JSON.parse(String(init.body)))
    const items = url.includes('/trades?') ? list() : []
    return Response.json({ items, total: items.length, limit: 25, offset: 0 })
  })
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
        <TradesPage />
      </AuthContext>
    </MemoryRouter>,
  )
  return { preview, save, list }
}

async function enterTrade() {
  const button = screen.getByRole('button', { name: 'Record trade' })
  await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false))
  fireEvent.click(button)
  const dialog = within(screen.getByRole('dialog'))
  for (const [field, value] of Object.entries({
    Ticker: 'BHP',
    'Trade date': trade.trade_date,
    Quantity: '10',
    'Unit price': '20',
    'Brokerage fees': '2.50',
  })) {
    fireEvent.change(dialog.getByLabelText(field), { target: { value } })
  }
  return dialog
}

it('opens a prefilled trade from the catalogue without submitting anything', async () => {
  const { preview, save } = show(true, [], '/trades?record=BHP')
  const dialog = within(await screen.findByRole('dialog'))
  expect(dialog.getByDisplayValue('BHP')).toBeTruthy()
  fireEvent.click(dialog.getByText('Cancel'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(preview).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
  expect(screen.getByRole('link', { name: 'Security catalogue' }).getAttribute('href')).toBe(
    '/securities',
  )
})

it('shows the cash change before saving and reloads the trade list', async () => {
  const { save, list } = show()
  const dialog = await enterTrade()
  const submit = dialog.getByText('Save trade')
  expect(submit.hasAttribute('disabled')).toBe(true)
  expect(await dialog.findByText('-$202.50')).toBeTruthy()
  expect(dialog.getByText('$200.00')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  list.mockReturnValue([trade])
  fireEvent.click(submit)
  expect(await screen.findByText(/BHP trade #7 recorded/)).toBeTruthy()
  expect(save).toHaveBeenCalledWith(expect.stringMatching(/\/trades$/), {
    ticker: 'BHP',
    trade_date: '2026-02-02',
    side: 'BUY',
    quantity: '10',
    price: '20',
    fees: '2.50',
    review: 'first',
    allow_match: false,
  })
  expect(await screen.findByRole('button', { name: 'Void BHP trade 7' })).toBeTruthy()
})

it('ignores a late preview for a previous price', async () => {
  const { preview, save } = show()
  let finish!: (response: Response) => void
  preview.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  const dialog = await enterTrade()
  await waitFor(() => expect(preview).toHaveBeenCalledOnce())
  fireEvent.change(dialog.getByLabelText('Unit price'), { target: { value: '21' } })
  preview.mockResolvedValueOnce(
    Response.json({ ...impact, gross: '210.00', cash_change: '-212.50', review: 'current' }),
  )
  await dialog.findByText('-$212.50')
  await act(async () => finish(Response.json(impact)))
  expect(dialog.queryByText('-$202.50')).toBeNull()
  fireEvent.click(dialog.getByText('Save trade'))
  await waitFor(() => expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0][1]).toMatchObject({ price: '21', review: 'current' })
})

it('requires explicit duplicate confirmation and discards it when a field changes', async () => {
  const { preview, save } = show()
  preview.mockImplementation(async () => Response.json({ ...impact, saved_matches: 1 }))
  const dialog = await enterTrade()
  const checkbox = await dialog.findByLabelText('This is a separate trade')
  fireEvent.click(dialog.getByText('Save trade'))
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(checkbox)
  preview.mockResolvedValueOnce(
    Response.json({ ...impact, cash_change: '197.50', saved_matches: 1, review: 'sale' }),
  )
  fireEvent.change(dialog.getByLabelText('Side'), { target: { value: 'SELL' } })
  expect(dialog.queryByText('-$202.50')).toBeNull()
  expect(dialog.getByText('Save trade').hasAttribute('disabled')).toBe(true)
  expect(await dialog.findByText('+$197.50')).toBeTruthy()
  const confirm = dialog.getByLabelText('This is a separate trade') as HTMLInputElement
  expect(confirm.checked).toBe(false)
  fireEvent.click(confirm)
  fireEvent.click(dialog.getByText('Save trade'))
  await waitFor(() => expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0][1]).toMatchObject({ allow_match: true, side: 'SELL', review: 'sale' })
})

it('keeps a rejected trade open and checks the ledger again before retrying', async () => {
  const { preview, save } = show()
  save.mockResolvedValueOnce(Response.json({ detail: 'Ledger changed.' }, { status: 409 }))
  const dialog = await enterTrade()
  await dialog.findByText('-$202.50')
  preview.mockResolvedValueOnce(Response.json({ detail: 'Too few units.' }, { status: 422 }))
  fireEvent.click(dialog.getByText('Save trade'))
  expect(await dialog.findByText('Ledger changed.')).toBeTruthy()
  expect(await dialog.findByText('Too few units.')).toBeTruthy()
  expect(dialog.getByText('Save trade').hasAttribute('disabled')).toBe(true)
  expect(dialog.getByDisplayValue('2.50')).toBeTruthy()
  fireEvent.click(dialog.getByText('Cancel'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(save).toHaveBeenCalledOnce()
})

it('voids one trade with its revision and a nonempty reason', async () => {
  const { save, list } = show(true, [trade])
  save.mockResolvedValueOnce(new Response(null, { status: 204 }))
  fireEvent.click(await screen.findByRole('button', { name: 'Void BHP trade 7' }))
  const dialog = within(screen.getByRole('dialog'))
  const reason = dialog.getByLabelText('Reason for change')
  fireEvent.change(reason, { target: { value: '   ' } })
  fireEvent.click(dialog.getByText('Void trade'))
  expect(save).not.toHaveBeenCalled()
  fireEvent.change(reason, { target: { value: 'Wrong account' } })
  list.mockReturnValue([])
  fireEvent.click(dialog.getByText('Void trade'))
  expect(await screen.findByText(/Trade #7 voided/)).toBeTruthy()
  expect(save).toHaveBeenCalledWith(expect.stringMatching(/\/trades\/7\/void$/), {
    revision: 2,
    reason: 'Wrong account',
  })
  expect(await screen.findByText(/No trades yet/)).toBeTruthy()
})

it('hides all trade writes from read-only users', async () => {
  show(false, [trade])
  expect(await screen.findByText('BHP Group')).toBeTruthy()
  expect(screen.queryByText('Record trade')).toBeNull()
  expect(screen.queryByText('Correct')).toBeNull()
  expect(screen.queryByText('Void')).toBeNull()
})
