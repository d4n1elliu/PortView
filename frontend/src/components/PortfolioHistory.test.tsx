// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { PortfolioHistoryPoint } from '../api/types'
import PortfolioHistory from './PortfolioHistory'

vi.mock('./ui/Chart', () => ({
  default: ({ label }: { label: string }) => <div role="img" aria-label={label} />,
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const missing: PortfolioHistoryPoint = {
  date: '2026-01-02',
  currency: 'AUD',
  market_value: null,
  cost_basis: null,
  unrealised_pnl: null,
  unpriced: ['CBA'],
}

function setup(points: PortfolioHistoryPoint[]) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(points)))
  render(<PortfolioHistory currency="AUD" />)
}

it('distinguishes unavailable, partial and carried dates from actual zero balances', async () => {
  const zero = {
    date: '2026-01-07',
    currency: 'AUD',
    market_value: '0.00',
    cost_basis: '0.00',
    unrealised_pnl: '0.00',
  }
  const priced = { ...zero, date: '2026-01-05', market_value: '10.00', cost_basis: '10.00' }
  setup([
    missing,
    { ...priced, unpriced: ['CBA'] },
    { ...priced, date: '2026-01-06', carried_forward: ['BHP'] },
    zero,
  ])

  expect((await screen.findByText(/excluded holdings/)).textContent).toContain('(CBA)')
  expect(screen.getByText(/earlier closes/).textContent).toContain('BHP')
  fireEvent.click(screen.getByText(/View chart data/))
  const table = within(await screen.findByRole('table'))
  expect(table.getByRole('row', { name: /02 Jan 2026/ }).textContent).toContain('Unavailable')
  expect(table.getByRole('row', { name: /05 Jan 2026/ }).textContent).toContain('Excluded CBA')
  expect(table.getByRole('row', { name: /06 Jan 2026/ }).textContent).toContain(
    'Earlier close for BHP',
  )
  expect(table.getByRole('row', { name: /07 Jan 2026/ }).textContent).toContain('$0.00')
})

it('does not draw a zero line when no position has a price', async () => {
  setup([missing])
  expect(await screen.findByText(/No open holdings could be valued/)).toBeTruthy()
  expect(screen.queryByRole('img')).toBeNull()
})

it('rejects history in a different currency before labelling the chart', async () => {
  setup([{ ...missing, currency: 'USD', market_value: '50.00' }])
  expect((await screen.findByRole('alert')).textContent).toContain('portfolio currency')
  expect(screen.queryByRole('img')).toBeNull()
})
