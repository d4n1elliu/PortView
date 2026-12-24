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
  fireEvent.click(screen.getByRole('button', { name: 'Upload' }))

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain(`Row 4, quantity: ${message}`)
  expect(onImported).not.toHaveBeenCalled()
})
