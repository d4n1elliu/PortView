// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import TradeImport from './TradeImport'

afterEach(cleanup)

it('shows the CSV row and available quantity when a sale exceeds the units held', async () => {
  const message = 'Cannot sell 7 BHP on 2026-03-17. Available quantity is 3.'
  const response = Response.json(
    { detail: 'Nothing was saved.', errors: [{ row: 4, column: 'quantity', message }] },
    { status: 422 },
  )
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
  const onImported = vi.fn()
  render(<TradeImport tickers={['BHP']} onImported={onImported} />)

  const file = new File(['2026-03-17,BHP,SELL,7,10'], 'trades.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [file] } })
  fireEvent.click(screen.getByRole('button', { name: 'Preview trades' }))

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain(`Row 4, quantity · ${message}`)
  expect(onImported).not.toHaveBeenCalled()
})

it('skips matches until reviewed and sends the updated selection on confirmation', async () => {
  const trade = {
    row_number: 2,
    trade_date: '2026-02-02',
    ticker: 'BHP',
    side: 'BUY',
    quantity: '10',
    price: '12',
    fees: '1',
  }
  const preview = (selected: boolean) =>
    Response.json({
      rows: [{ trade, selected, currency: 'AUD', saved_matches: 1, repeats_row: null }],
      buys: selected ? 1 : 0,
      sells: 0,
      fees: selected ? { AUD: '1' } : {},
      review: selected ? 'updated' : 'initial',
      errors: [],
    })
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(preview(false))
    .mockResolvedValueOnce(preview(true))
    .mockResolvedValueOnce(Response.json({ imported: 1 }))
  vi.stubGlobal('fetch', fetch)
  const onImported = vi.fn()
  render(<TradeImport tickers={['BHP']} onImported={onImported} />)
  const file = new File(['test'], 'test.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [file] } })
  fireEvent.click(screen.getByText('Preview trades'))
  expect((await screen.findByText('Confirm import (0)')).hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByLabelText('Include row 2'))
  expect(fetch).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Update preview'))
  const confirm = await screen.findByText('Confirm import (1)')
  expect(onImported).not.toHaveBeenCalled()
  fireEvent.click(confirm)
  await vi.waitFor(() => expect(onImported).toHaveBeenCalledWith('Imported 1 trade from test.csv.'))
  expect(fetch.mock.calls[2][1].body.get('review')).toBe('updated')
  expect(fetch.mock.calls[2][1].body.get('keep')).toBe('2')
  expect(onImported).toHaveBeenCalledOnce()
})
