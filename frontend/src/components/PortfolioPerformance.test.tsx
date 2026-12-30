// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'

import type {
  ContributionReport,
  PortfolioPerformance as Performance,
  RiskReport,
} from '../api/types'
import PortfolioPerformance from './PortfolioPerformance'

vi.mock('./ui/Chart', () => ({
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
  render(
    <MemoryRouter>
      <PortfolioPerformance currency="AUD" />
    </MemoryRouter>,
  )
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

const metrics = {
  annualised_volatility: '0.134',
  current_drawdown: '-0.06',
  current_peak_date: '2026-04-01',
  current_drawdown_days: 2,
  max_drawdown: '-0.12',
  peak_date: '2026-03-03',
  trough_date: '2026-03-05',
  recovery_date: '2026-03-15',
  recovery_days: 10,
  duration_days: 12,
}
const risk: RiskReport = {
  basis: 'price',
  period: 'inception',
  as_of: '2026-04-03',
  start_date: '2026-01-02',
  observations: 65,
  sparse_history: false,
  portfolio: metrics,
  benchmark_ticker: 'VAS',
  benchmark: {
    ...metrics,
    max_drawdown: '-0.08',
    recovery_days: null,
    recovery_date: null,
    duration_days: 31,
  },
  drawdowns: [
    { as_of: '2026-03-03', portfolio: '0', benchmark: '0' },
    { as_of: '2026-03-05', portfolio: '-0.12', benchmark: '-0.08' },
    { as_of: '2026-04-03', portfolio: '-0.06', benchmark: '-0.06' },
  ],
}

it('limits price warnings to affected periods and shows the selected risk coverage', async () => {
  const partial = { unpriced: ['CBA'], carried_forward: ['BHP'] }
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ ...price, periods: [price.periods[0], { ...price.periods[1], ...partial }] }),
    )
    .mockResolvedValueOnce(Response.json({ ...risk, ...partial }))
  vi.stubGlobal('fetch', fetch)
  render(<PortfolioPerformance currency="AUD" />)
  const inception = await screen.findByRole('button', { name: /Since inception/ })
  expect(inception.textContent).toContain('Priced holdings only')
  expect(screen.getByText(/excluded holdings/).textContent).toContain('CBA')
  expect(screen.getByText(/earlier closes/).textContent).toContain('BHP')
  fireEvent.click(screen.getByRole('button', { name: /1 month/ }))
  expect(screen.queryByText(/excluded holdings/)).toBeNull()
  expect(screen.queryByText(/earlier closes/)).toBeNull()
  fireEvent.click(inception)
  toggle('Risk & drawdown')
  await screen.findByLabelText('Risk summary')
  expect(screen.getByText(/excluded holdings/).textContent).toContain('CBA')
  expect(screen.getByText(/earlier closes/).textContent).toContain('BHP')
})

it('explains missing prices instead of showing a flat return with no priced holdings', async () => {
  const period = {
    ...price.periods[1],
    unpriced: ['CBA'],
    portfolio_return: null,
    start_date: null,
  }
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ ...price, periods: [period], growth: [] })),
  )
  render(<PortfolioPerformance currency="AUD" />)
  expect(await screen.findByText(/at least one priced holding/)).toBeTruthy()
  expect(screen.getByText(/excluded holdings/).textContent).toContain('CBA')
  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.queryByText('0.0%')).toBeNull()
})

it('loads risk on demand and distinguishes current, recovered and ongoing declines', async () => {
  const fetch = setup()
  await screen.findByRole('img')
  expect(fetch.mock.calls.map(([url]) => url).some((url) => url.includes('/risk'))).toBe(false)
  fetch.mockResolvedValueOnce(Response.json(risk))
  toggle('Risk & drawdown')
  const stats = within(await screen.findByLabelText('Risk summary'))
  expect(stats.getByText('13.4%')).toBeTruthy()
  expect(stats.getByText('-12.0%')).toBeTruthy()
  expect(stats.getByText('VAS -8.0%')).toBeTruthy()
  expect(screen.getByText(/below its 01 Apr 2026 peak for 2 days/)).toBeTruthy()
  expect(
    within(screen.getByLabelText('Portfolio maximum drawdown')).getByText('10 days'),
  ).toBeTruthy()
  expect(within(screen.getByLabelText('VAS maximum drawdown')).getByText('Ongoing')).toBeTruthy()
  expect(screen.getByRole('img', { name: /Drawdown from peak, price only/ }).textContent).toBe(
    'Portfolio, VAS',
  )
  toggle('Returns')
  expect(screen.queryByLabelText('Risk summary')).toBeNull()
  expect(screen.getByRole('img', { name: /Portfolio return/ })).toBeTruthy()
})

it('keeps the period across risk views and suppresses unavailable benchmark and volatility', async () => {
  const fetch = setup()
  fireEvent.click(await screen.findByRole('button', { name: /1 month/ }))
  fetch.mockResolvedValueOnce(Response.json({ ...risk, period: '1m' }))
  toggle('Risk & drawdown')
  await screen.findByLabelText('Risk summary')
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/risk\?basis=price&period=1m$/)
  fetch.mockResolvedValueOnce(Response.json(total)).mockResolvedValueOnce(
    Response.json({
      ...risk,
      period: '1m',
      basis: 'total',
      benchmark: null,
      benchmark_ticker: null,
      sparse_history: true,
      portfolio: { ...metrics, annualised_volatility: null },
      drawdowns: risk.drawdowns.map((p) => ({ ...p, benchmark: null })),
    }),
  )
  toggle('Total return')
  expect((await screen.findByRole('img', { name: /including income, 1 month/ })).textContent).toBe(
    'Portfolio',
  )
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/risk\?basis=total&period=1m$/)
  expect(screen.getByText(/Volatility is unavailable/)).toBeTruthy()
  expect(screen.getByText(/Benchmark risk requires/)).toBeTruthy()
  expect(screen.getByText(/waiting for the next/)).toBeTruthy()
  expect(screen.queryByLabelText('VAS maximum drawdown')).toBeNull()
})

it('withholds mismatched risk, retries and handles insufficient observations', async () => {
  const fetch = setup()
  await screen.findByRole('img')
  fetch.mockResolvedValueOnce(Response.json({ ...risk, period: '1y' }))
  toggle('Risk & drawdown')
  expect((await screen.findByRole('alert')).textContent).toContain('do not match')
  expect(screen.queryByRole('img')).toBeNull()
  fetch.mockResolvedValueOnce(
    Response.json({ ...risk, portfolio: null, benchmark: null, drawdowns: [] }),
  )
  toggle('Try again')
  expect(await screen.findByText(/at least two valuations/)).toBeTruthy()
  expect(screen.queryByLabelText('Risk summary')).toBeNull()
})

it('treats a flat series as zero risk without a recovery date', async () => {
  const fetch = setup()
  await screen.findByRole('img')
  fetch.mockResolvedValueOnce(
    Response.json({
      ...risk,
      benchmark: null,
      benchmark_ticker: null,
      portfolio: {
        ...metrics,
        annualised_volatility: '0',
        current_drawdown: '0',
        current_drawdown_days: 0,
        peak_date: null,
        trough_date: null,
        recovery_date: null,
        recovery_days: null,
        duration_days: null,
        max_drawdown: '0',
      },
      drawdowns: risk.drawdowns.map((p) => ({ ...p, portfolio: '0', benchmark: null })),
    }),
  )
  toggle('Risk & drawdown')
  expect(await screen.findByText(/had no drawdown/)).toBeTruthy()
  expect(within(screen.getByLabelText('Risk summary')).getAllByText('0.0%')).toHaveLength(3)
  expect(screen.queryByText('Ongoing')).toBeNull()
})

const contributions: ContributionReport = {
  basis: 'price',
  period: 'inception',
  as_of: price.as_of,
  start_date: price.periods[1].start_date,
  portfolio_return: '0.155',
  currency: 'AUD',
  holdings: [
    { ticker: 'BHP', sector: 'Materials', closed: false, contribution: '0.18', cash_income: null },
    { ticker: 'RIO', sector: 'Materials', closed: true, contribution: '-0.025', cash_income: null },
  ],
  sectors: [{ sector: 'Materials', contribution: '0.155', cash_income: null }],
  unpriced: ['CBA'],
  carried_forward: ['BHP'],
}

it('loads contributions on demand and switches grouping without another request', async () => {
  const fetch = setup()
  await screen.findByRole('img')
  expect(fetch).toHaveBeenCalledTimes(1)
  fetch.mockResolvedValueOnce(Response.json(contributions))
  toggle('Contributions')
  const rows = within(await screen.findByRole('list', { name: 'Holding contributions' }))
  expect(rows.getByRole('link', { name: 'BHP' }).getAttribute('href')).toBe('/securities/BHP')
  expect(rows.getByText('Closed')).toBeTruthy()
  expect(rows.getByText('+18.0 pp')).toBeTruthy()
  expect(rows.getByText('-2.5 pp')).toBeTruthy()
  expect(screen.getByText(/excluded holdings/).textContent).toContain('CBA')
  expect(screen.getByText(/earlier closes/).textContent).toContain('BHP')
  toggle('Sector')
  const sectors = within(screen.getByRole('list', { name: 'Sector contributions' }))
  expect(sectors.getByText('+15.5 pp')).toBeTruthy()
  expect(sectors.queryByText('Closed')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(2)
  toggle('Returns')
  expect(screen.queryByLabelText('Sector contributions')).toBeNull()
})

it('keeps the selected grouping and period when including income', async () => {
  const fetch = setup()
  fireEvent.click(await screen.findByRole('button', { name: /1 month/ }))
  const monthly = {
    ...contributions,
    period: '1m',
    start_date: price.periods[0].start_date,
    portfolio_return: '0.05',
    holdings: [{ ...contributions.holdings[0], contribution: '0.05' }],
    sectors: [{ ...contributions.sectors[0], contribution: '0.05' }],
  }
  fetch.mockResolvedValueOnce(Response.json(monthly))
  toggle('Contributions')
  await screen.findByText('+5.0 pp')
  toggle('Sector')
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/contributions\?basis=price&period=1m$/)
  fetch.mockResolvedValueOnce(Response.json(total)).mockResolvedValueOnce(
    Response.json({
      ...monthly,
      basis: 'total',
      portfolio_return: '0.06',
      holdings: [{ ...monthly.holdings[0], contribution: '0.06', cash_income: '11.00' }],
      sectors: [{ ...monthly.sectors[0], contribution: '0.06', cash_income: '11.00' }],
    }),
  )
  toggle('Total return')
  const rows = within(await screen.findByRole('list', { name: 'Sector contributions' }))
  expect(rows.getByText('+6.0 pp')).toBeTruthy()
  expect(rows.getByText('$11.00')).toBeTruthy()
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/contributions\?basis=total&period=1m$/)
  expect(screen.getByText(/Net income is already included/)).toBeTruthy()
  expect(screen.getByText(/waiting for/)).toBeTruthy()
})

it.each([
  { period: '1m' },
  { basis: 'total' },
  { portfolio_return: '0.14' },
  { as_of: '2026-04-04' },
  { start_date: '2026-01-01' },
])('rejects a mismatched breakdown %o and can retry', async (mismatch) => {
  const fetch = setup()
  await screen.findByRole('img')
  fetch.mockResolvedValueOnce(Response.json({ ...contributions, ...mismatch }))
  toggle('Contributions')
  expect((await screen.findByRole('alert')).textContent).toContain('do not match')
  expect(screen.queryByText('Closed')).toBeNull()
  fetch.mockResolvedValueOnce(Response.json(contributions))
  toggle('Try again')
  expect(await screen.findByText('Closed')).toBeTruthy()
})

it('keeps the direction of contributions smaller than one basis point', async () => {
  const fetch = setup()
  await screen.findByRole('img')
  fetch.mockResolvedValueOnce(
    Response.json({
      ...contributions,
      holdings: [
        { ...contributions.holdings[0], contribution: '0.155001' },
        { ...contributions.holdings[1], contribution: '-0.000001' },
      ],
    }),
  )
  toggle('Contributions')
  expect(await screen.findByText('-0.0001 pp')).toBeTruthy()
})

it('displays missing coverage even when every holding is unpriced', async () => {
  const fetch = setup()
  await screen.findByRole('img')
  fetch.mockResolvedValueOnce(Response.json({ ...contributions, holdings: [], sectors: [] }))
  toggle('Contributions')
  expect(await screen.findByText(/No priced holdings/)).toBeTruthy()
  expect(screen.getByText(/excluded holdings/).textContent).toContain('CBA')
})
