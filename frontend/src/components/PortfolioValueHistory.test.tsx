// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import type {
  PortfolioReturns,
  PortfolioValueHistory as History,
  PortfolioValuePoint,
} from '../api/types'
import PortfolioValueHistory from './PortfolioValueHistory'

const chart = vi.hoisted(() => vi.fn())
vi.mock('./ui/Chart', () => ({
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

const deposit: PortfolioValuePoint = {
  date: '2026-03-01',
  holdings: '0.00',
  cash: '500.00',
  total: '500.00',
  deposits: '500.00',
  withdrawals: '0.00',
  net_deposits: '500.00',
  stale: false,
}

const closing: PortfolioValuePoint = {
  date: '2026-03-31',
  holdings: '120.00',
  cash: '350.00',
  total: '470.00',
  deposits: '0.00',
  withdrawals: '50.00',
  net_deposits: '450.00',
  stale: false,
}

const history: History = {
  currency: 'AUD',
  period: 'inception',
  as_of: closing.date,
  opening_value: '0.00',
  deposits: '500.00',
  withdrawals: '50.00',
  investment_change: '20.00',
  cash_incomplete_from: null,
  points: [deposit, closing],
  returns: null,
}

const comparison: PortfolioReturns = {
  start_date: deposit.date,
  end_date: closing.date,
  money_weighted: { period_return: '0.04', annualised: null, reason: null },
  time_weighted: { period_return: '0.04', annualised: null, reason: null },
  flows: [
    { date: deposit.date, kind: 'deposit', amount: '-500.00' },
    { date: closing.date, kind: 'withdrawal', amount: '50.00' },
    { date: closing.date, kind: 'closing', amount: '470.00' },
  ],
}

function setup(...responses: History[]) {
  const fetch = vi.fn(async () => Response.json(responses.shift()))
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter>
      <PortfolioValueHistory currencies={['AUD', 'USD']} />
    </MemoryRouter>,
  )
  return fetch
}

function stat(name: string) {
  return screen.getByText(name, { selector: 'dt' }).nextElementSibling?.textContent
}

it('shows period returns and signed investor flows without annualising a short period', async () => {
  const fetch = setup({ ...history, returns: comparison })
  const panel = within(await screen.findByRole('region', { name: 'Returns including cash' }))
  expect(panel.getAllByText('+4.00%')).toHaveLength(2)
  expect(panel.queryByText(/Annualised XIRR/)).toBeNull()
  expect(panel.getByText(/365 days/)).toBeTruthy()
  fireEvent.click(panel.getByText('Cash flows used for XIRR'))
  const table = within(panel.getByRole('table', { name: 'Investor cash flows in AUD' }))
  expect(table.getByRole('row', { name: /01 Mar 2026 Deposit -\$500.00/ })).toBeTruthy()
  expect(table.getByRole('row', { name: /Withdrawal \+\$50.00/ })).toBeTruthy()
  expect(table.getByRole('row', { name: /Closing value \+\$470.00/ })).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('separates annualised XIRR from period returns and updates both when switching currencies', async () => {
  const long: PortfolioReturns = {
    ...comparison,
    start_date: '2024-03-31',
    money_weighted: { period_return: '0.21', annualised: '0.1', reason: null },
    time_weighted: { period_return: '0.1449', annualised: '0.07', reason: null },
  }
  const flat = { period_return: '0', annualised: null, reason: null }
  setup(
    { ...history, returns: long },
    {
      ...history,
      currency: 'USD',
      returns: { ...comparison, money_weighted: flat, time_weighted: flat },
    },
  )
  await screen.findByText('Annualised XIRR +10.00%')
  expect(stat('Money-weighted return')).toContain('+21.00%')
  expect(stat('Time-weighted return')).toContain('+14.49%')
  expect(screen.getByText('Annualised +7.00%')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Value history currency'), { target: { value: 'USD' } })
  await screen.findByRole('img', { name: /USD/ })
  expect(stat('Money-weighted return')).toBe('0.00%')
  expect(screen.queryByText(/Annualised XIRR/)).toBeNull()
})

it('preserves the other comparison rate when one calculation is unreliable', async () => {
  const reason = 'These cash flows do not give a reliable, unique XIRR.'
  setup({
    ...history,
    returns: {
      ...comparison,
      money_weighted: { period_return: null, annualised: null, reason },
      time_weighted: { period_return: '-0.035', annualised: null, reason: null },
    },
  })
  await screen.findByText(reason)
  expect(stat('Money-weighted return')).toContain('—')
  expect(stat('Time-weighted return')).toBe('-3.50%')
})

it('explains a shared warning once and never displays missing rates as zero', async () => {
  const reason = 'Returns need current opening and closing prices.'
  const unavailable = { period_return: null, annualised: null, reason }
  setup({
    ...history,
    returns: {
      start_date: null,
      end_date: null,
      flows: [],
      money_weighted: unavailable,
      time_weighted: unavailable,
    },
  })
  await screen.findByText(reason)
  expect(screen.queryByText('0.00%')).toBeNull()
  expect(screen.queryByText('Cash flows used for XIRR')).toBeNull()
})

it('distinguishes investment change from transfers and switches to the cash breakdown locally', async () => {
  const fetch = setup(history)
  await screen.findByRole('img', { name: 'Total portfolio value and net deposits in AUD' })
  expect(stat('Opening value')).toBe('$0.00')
  expect(stat('Closing value')).toBe('$470.00')
  expect(stat('Investment change')).toBe('+$20.00')
  expect(stat('Withdrawals')).toBe('$50.00')
  expect(chart).toHaveBeenLastCalledWith(
    expect.objectContaining({
      series: [
        expect.objectContaining({
          name: 'Total value',
          data: [
            [deposit.date, 500],
            [closing.date, 470],
          ],
        }),
        expect.objectContaining({
          name: 'Net deposits',
          step: 'end',
          data: [
            [deposit.date, 500],
            [closing.date, 450],
          ],
        }),
      ],
    }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Holdings and cash' }))
  expect(screen.getByRole('img', { name: 'Holdings and cash in AUD' })).toBeTruthy()
  expect(chart).toHaveBeenLastCalledWith(
    expect.objectContaining({
      series: [
        expect.objectContaining({
          name: 'Holdings',
          data: [
            [deposit.date, 0],
            [closing.date, 120],
          ],
        }),
        expect.objectContaining({
          name: 'Cash',
          data: [
            [deposit.date, 500],
            [closing.date, 350],
          ],
        }),
      ],
    }),
  )
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('requests the selected period and currency, refusing a mismatched response until retry', async () => {
  const month = { ...history, period: '1m' as const, investment_change: '-1.00' }
  const fetch = setup(history, month, month, { ...month, currency: 'USD' })
  await screen.findByRole('img')
  fireEvent.change(screen.getByLabelText('Value history period'), { target: { value: '1m' } })
  expect(await screen.findByText('-$1.00')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Value history currency'), { target: { value: 'USD' } })
  expect((await screen.findByRole('alert')).textContent).toContain('does not match')
  expect(screen.queryByRole('img')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByRole('img', { name: /in USD/ })
  expect(fetch).toHaveBeenLastCalledWith(
    expect.stringMatching(/value-history\?currency=USD&period=1m$/),
    expect.anything(),
  )
  expect(stat('Closing value')).toContain('USD')
})

it('keeps missing values out of the line and labels stale prices in the table', async () => {
  const gap = { ...deposit, date: '2026-03-15', deposits: '0.00', holdings: null, total: null }
  setup({ ...history, points: [deposit, gap, { ...closing, stale: true }] })
  await screen.findByRole('img')
  const option = chart.mock.lastCall?.[0]
  expect(option.series[0].data[1]).toEqual([gap.date, '-'])
  expect(option.tooltip.valueFormatter('-')).toBe('—')
  expect(option.tooltip.valueFormatter(0)).toBe('$0.00')
  expect(screen.getByRole('link', { name: 'Review holdings' }).getAttribute('href')).toBe(
    '/holdings',
  )
  expect(
    screen.getByRole('link', { name: 'Review current price issues' }).getAttribute('href'),
  ).toBe('/portfolio/data-quality')
  fireEvent.click(screen.getByText('Valuations by date'))
  const table = within(screen.getByRole('table'))
  expect(table.getAllByRole('rowheader')[0].textContent).toContain('Stale')
  expect(table.getAllByText('—')).toHaveLength(2)
})

it('only links to price checks for issues affecting the latest valuation', async () => {
  const gap = { ...deposit, holdings: null, total: null }
  setup(
    { ...history, points: [gap, { ...deposit, date: '2026-03-15', stale: true }, closing] },
    { ...history, period: 'ytd', points: [deposit, { ...closing, holdings: null, total: null }] },
  )
  await screen.findByRole('link', { name: 'Review holdings' })
  const prices = { name: 'Review current price issues' }
  expect(screen.queryByRole('link', prices)).toBeNull()
  fireEvent.change(screen.getByLabelText('Value history period'), { target: { value: 'ytd' } })
  expect((await screen.findByRole('link', prices)).getAttribute('href')).toBe(
    '/portfolio/data-quality',
  )
})

it('keeps valid holdings visible if cash history is incomplete for the entire period', async () => {
  setup({
    ...history,
    opening_value: null,
    cash_incomplete_from: deposit.date,
    investment_change: null,
    points: history.points.map((point) => ({ ...point, cash: null, total: null })),
  })
  await screen.findByRole('img', { name: 'Holdings and cash in AUD' })
  expect(stat('Closing value')).toBe('—')
  expect(stat('Investment change')).toBe('—')
  expect(screen.getByRole('link', { name: 'Review cash activity' }).getAttribute('href')).toBe(
    '/cash',
  )
  expect(screen.getByRole('link', { name: 'Check data quality' }).getAttribute('href')).toBe(
    '/portfolio/data-quality',
  )
  expect(screen.getByText(/unavailable from 01 Mar 2026/)).toBeTruthy()
})

it('pages the newest valuations first and handles an empty period', async () => {
  const points = Array.from({ length: 11 }, (_, i) => ({
    ...deposit,
    date: '2026-03-' + String(i + 1).padStart(2, '0'),
  }))
  setup({ ...history, points }, { ...history, period: 'ytd', points: [] })
  fireEvent.click(await screen.findByText('Valuations by date'))
  expect(screen.getAllByRole('rowheader')[0].textContent).toBe('11 Mar 2026')
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('rowheader').textContent).toBe('01 Mar 2026')
  fireEvent.change(screen.getByLabelText('Value history period'), { target: { value: 'ytd' } })
  expect(await screen.findByText(/No cash or trade activity/)).toBeTruthy()
  expect(screen.queryByRole('table')).toBeNull()
})
