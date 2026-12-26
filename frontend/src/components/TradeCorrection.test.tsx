// @vitest-environment jsdom

import { MemoryRouter } from 'react-router'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import TradeCorrection from './TradeCorrection'
import ImportHistory from './ImportHistory'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const trade = {
  id: 10,
  revision: 2,
  voided_at: null,
  trade_date: '2026-02-02',
  side: 'BUY' as const,
  ticker: 'BHP',
  quantity: '10',
  price: '40',
  fees: '2',
  created_at: '2026-02-02T00:00:00Z',
  security_name: 'BHP',
  currency: 'AUD',
}
function stubDialog() {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
}

it('sends the edited trade, reason and revision and keeps rejected changes visible', async () => {
  stubDialog()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ detail: 'A later sale would be short.' }, { status: 409 }),
    )
  vi.stubGlobal('fetch', fetch)
  const changed = vi.fn()
  render(<TradeCorrection trade={trade} tickers={['BHP']} onClose={vi.fn()} onChanged={changed} />)
  fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '4' } })
  fireEvent.change(screen.getByLabelText('Reason for change'), {
    target: { value: 'Wrong quantity' },
  })
  fireEvent.click(screen.getByText('Save correction'))
  expect((await screen.findByRole('alert')).textContent).toContain('later sale')
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({
    revision: 2,
    quantity: '4',
    reason: 'Wrong quantity',
  })
  expect(changed).not.toHaveBeenCalled()
})

it('shows the affected trades before rollback and requires confirmation', async () => {
  stubDialog()
  const batch = {
    id: 3,
    revision: 2,
    file_name: 'test.csv',
    row_count: 2,
    created_at: trade.created_at,
    imported_by: 'Operations',
    rolled_back_at: null,
  }
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ items: [batch], total: 1, offset: 0, limit: 10 }))
    .mockResolvedValueOnce(
      Response.json([trade, { ...trade, id: 11, voided_at: trade.created_at }]),
    )
    .mockResolvedValueOnce(Response.json(batch))
  vi.stubGlobal('fetch', fetch)
  const changed = vi.fn()
  render(
    <MemoryRouter>
      <ImportHistory canImport onRolledBack={changed} />
    </MemoryRouter>,
  )
  fireEvent.click(await screen.findByText(/test.csv/))
  expect(await screen.findByText('Confirm rollback')).toBeTruthy()
  expect(screen.getByText('11 · Voided')).toBeTruthy()
  expect(screen.getByText(/removes 1 active trade,/)).toBeTruthy()
  expect(changed).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Reason for change'), { target: { value: 'Wrong file' } })
  fireEvent.click(screen.getByText('Confirm rollback'))
  await waitFor(() => expect(changed).toHaveBeenCalledOnce())
  expect(fetch.mock.calls[2][0]).toMatch(/trades\/imports\/3\/rollback$/)
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ revision: 2, reason: 'Wrong file' })
})
