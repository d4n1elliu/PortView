// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'

import type { PortfolioPerformance as Performance } from '../api/types'
import PortfolioPerformance from './PortfolioPerformance'

vi.mock('./Chart', () => ({
  default: ({ label, option }: { label: string; option: { series: { name: string }[] } }) => (
    <div role="img" aria-label={label}>
      {option.series.map((line) => line.name).join(', ')}
    </div>
  ),
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const price: Performance = {
  as_of: '2026-04-03',
  benchmark: 'VAS',
  periods: [
    { period: '1m', start_date: '2026-03-03', portfolio_return: '0.05', benchmark_return: '0.01' },
    {
      period: 'inception',
      start_date: '2026-01-02',
      portfolio_return: '0.155',
      benchmark_return: '0.01',
    },
  ],
  growth: [
    { date: '2026-01-02', portfolio: '1', benchmark: '1' },
    { date: '2026-03-03', portfolio: '1.1', benchmark: '1' },
    { date: '2026-04-03', portfolio: '1.155', benchmark: '1.01' },
  ],
}

const total: Performance = {
  ...price,
  periods: [
    { ...price.periods[0], portfolio_return: '0.06', benchmark_return: '0.03' },
    { ...price.periods[1], portfolio_return: '0.166', benchmark_return: null },
  ],
  growth: [
    { ...price.growth[0], benchmark: null },
    price.growth[1],
    { ...price.growth[2], portfolio: '1.166', benchmark: '1.03' },
  ],
  attribution: {
    '1m': { price_return: '0.05', income_contribution: '0.01', cash_income: '11.00' },
    inception: { price_return: '0.155', income_contribution: '0.011', cash_income: '11.00' },
  },
  pending_income: '8.35',
  excluded_income: '5.00',
}

function setup() {
  const fetch = vi.fn(async (url: string) =>
    Response.json(url.endsWith('?basis=total') ? total : price),
  )
  vi.stubGlobal('fetch', fetch)
  render(<PortfolioPerformance currency="AUD" />)
  return fetch
}

function toggle(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

it('keeps the selected period and compares matching return types', async () => {
  const fetch = setup()
  fireEvent.click(await screen.findByRole('button', { name: /1 month/ }))
  expect(screen.getByText(/Portfolio versus VAS/).textContent).toContain('+4.0 pp')
  toggle('Total return')
  const breakdown = within(await screen.findByLabelText('Return breakdown'))
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/portfolio\/performance\?basis=total$/)
  expect(screen.getByRole('button', { name: /1 month/ }).getAttribute('aria-pressed')).toBe('true')
  for (const value of ['+5.0%', '+1.0 pp', '$11.00', '+6.0%'])
    expect(breakdown.getByText(value)).toBeTruthy()
  expect(screen.getByText(/Portfolio versus VAS/).textContent).toContain('+3.0 pp')
  expect(screen.getByRole('img').textContent).toContain('Portfolio, VAS')
  toggle('Price return')
  expect((await screen.findByRole('img')).textContent).toContain('Portfolio, VAS')
  expect(screen.queryByLabelText('Return breakdown')).toBeNull()
  expect(screen.queryByText(/waiting for/)).toBeNull()
})

it('discloses missing coverage and omits the benchmark for the affected period', async () => {
  setup()
  toggle('Total return')
  expect(await screen.findByText(/Benchmark comparison unavailable/)).toBeTruthy()
  expect(screen.getByRole('img').textContent).toBe('Portfolio')
  expect(screen.getByText(/waiting for/).textContent).toContain('$8.35')
  expect(screen.getByText(/falls outside/).textContent).toContain('$5.00')
  expect(screen.getByText('+1.1 pp')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /1 month/ }))
  expect(screen.queryByText(/Benchmark comparison unavailable/)).toBeNull()
})

it('does not relabel price figures as total returns during an error', async () => {
  const fetch = setup()
  await screen.findByRole('img')
  fetch.mockResolvedValueOnce(
    Response.json({ detail: 'Unable to calculate totals.' }, { status: 422 }),
  )
  toggle('Total return')
  expect((await screen.findByRole('alert')).textContent).toContain('Unable to calculate totals.')
  expect(screen.queryByRole('img')).toBeNull()
  toggle('Try again')
  expect(await screen.findByLabelText('Return breakdown')).toBeTruthy()
})

it('rejects a legacy price-only response when total return is requested', async () => {
  const fetch = setup()
  await screen.findByRole('img')
  fetch.mockResolvedValueOnce(Response.json(price))
  toggle('Total return')
  expect((await screen.findByRole('alert')).textContent).toContain(
    'requested return type is unavailable',
  )
  expect(screen.queryByRole('img')).toBeNull()
})
