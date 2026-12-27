// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import type { HealthReport } from '../api/health'
import PortfolioHealth from './PortfolioHealth'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

const base: HealthReport = {
  as_of: '2026-03-03',
  has_activity: true,
  preferences: {
    can_manage: true,
    email_available: true,
    email_kinds: ['stale_price'],
    drawdown_limit_pct: '10.00',
  },
  alerts: [],
  unavailable: [],
  drawdown: { as_of: '2026-03-02', peak_date: '2026-02-26', decline_pct: '0' },
}
const issues: HealthReport = {
  ...base,
  drawdown: null,
  unavailable: ['Drawdown needs a single trading currency.'],
  alerts: [
    {
      kind: 'drift',
      currency: 'AUD',
      ticker: null,
      drift_pp: '-5.25',
      target_pct: '20',
      limit_pp: '5',
    },
    { kind: 'concentration', currency: 'AUD', ticker: 'TLS', weight_pct: '50', limit_pct: '25' },
    { kind: 'missing_price', currency: 'USD', ticker: 'XYZ', price_date: null },
    { kind: 'stale_price', currency: 'USD', ticker: 'ABC', price_date: '2026-02-11' },
    { kind: 'cash_shortfall', currency: 'USD', first_shortfall_on: '2026-02-09' },
    { kind: 'oversold', currency: 'USD', ticker: 'MSFT', units: '0.000001' },
  ],
}

function setup(report: HealthReport = base) {
  const fetch = vi.fn<typeof window.fetch>().mockResolvedValueOnce(Response.json(report))
  vi.stubGlobal('fetch', fetch)
  const refresh = vi.fn()
  const { unmount } = render(
    <MemoryRouter>
      <PortfolioHealth onRefresh={refresh} />
    </MemoryRouter>,
  )
  return { fetch, refresh, unmount }
}

async function click(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

function href(name: string) {
  return screen.getByRole('link', { name }).getAttribute('href')
}

it('prioritises critical issues and links filtered alerts to the right market or ticker', async () => {
  setup(issues)
  await screen.findByText('6 alerts')
  expect(screen.queryByRole('list')).toBeNull()
  await click('3 Critical')
  expect(screen.getAllByRole('listitem')).toHaveLength(3)
  expect(href('Check cash history')).toBe('/cash?currency=USD')
  expect(href('Check prices')).toBe('/securities/XYZ')
  expect(href('Review trades')).toBe('/securities/MSFT')
  expect(screen.getByText(/0.000001 units/)).toBeTruthy()
  expect(screen.getByText(/09 Feb 2026/)).toBeTruthy()
  await click('2 Warning')
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  expect(screen.getByText(/11 Feb 2026/)).toBeTruthy()
  expect(href('Check prices')).toBe('/securities/ABC')
  expect(screen.getByText(/above the 25% limit/)).toBeTruthy()
  await click('1 Review')
  expect(screen.getByText('AUD cash · Allocation drift')).toBeTruthy()
  expect(screen.getByText(/5.25 pp below the 20% target/)).toBeTruthy()
  expect(href('Review AUD allocation')).toBe('/allocation?currency=AUD')
  await click('Show all')
  const rows = screen.getAllByRole('listitem')
  expect(rows).toHaveLength(6)
  expect(rows[0].textContent).toContain('Critical')
  expect(rows.at(-1)?.textContent).toContain('Review')
  expect(screen.getByText(issues.unavailable[0])).toBeTruthy()
  await click('Hide details')
  expect(screen.queryByRole('list')).toBeNull()
})

it('clears resolved alerts when the dashboard is refreshed and reports limited coverage', async () => {
  const { fetch, refresh } = setup(issues)
  await click('3 Critical')
  fetch.mockResolvedValueOnce(
    Response.json({
      ...base,
      drawdown: null,
      unavailable: ['Drawdown needs at least two valuations.'],
    }),
  )
  await click('Refresh dashboard')
  await screen.findByText('Partial checks')
  expect(refresh).toHaveBeenCalledOnce()
  expect(screen.queryByText('No alerts')).toBeNull()
  expect(screen.queryByRole('listitem')).toBeNull()
  expect(screen.getByText(/two valuations/)).toBeTruthy()
  fetch.mockResolvedValueOnce(Response.json(base))
  await click('Refresh dashboard')
  await screen.findByText('No alerts')
  expect(screen.queryByText('Unavailable checks')).toBeNull()
})

it('keeps an empty portfolio distinct from a successful health check', async () => {
  setup({ ...base, has_activity: false, drawdown: null })
  expect(await screen.findByText(/first trade or cash entry/)).toBeTruthy()
  expect(screen.queryByText('No alerts')).toBeNull()
})

it('uses the account limit at equality and persists only the changed limit', async () => {
  localStorage.setItem('portview.drawdownLimitPct', '23')
  const report = { ...base, drawdown: { ...base.drawdown!, decline_pct: '10.000000' } }
  const { fetch, unmount } = setup(report)
  await click('View alerts')
  expect(href('Health alert history')).toBe('/portfolio/alerts')
  expect(href('View drawdown')).toBe('/dashboard#drawdown')
  expect(href('Manage health alert emails')).toBe('/account#health-alerts')
  const limit = screen.getByLabelText('Drawdown limit (%)')
  for (const value of ['', '0', '-1', '100.01', '10.001']) {
    fireEvent.change(limit, { target: { value } })
    expect(screen.getByRole('button', { name: 'Apply' })).toHaveProperty('disabled', true)
  }
  fireEvent.change(limit, { target: { value: '10.01' } })
  const preferences = { ...base.preferences, drawdown_limit_pct: '10.01' }
  fetch.mockResolvedValueOnce(Response.json(preferences))
  await click('Apply')
  expect(await screen.findByText('No alerts')).toBeTruthy()
  expect(fetch).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/portfolio\/health\/preferences$/),
    expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ drawdown_limit_pct: '10.01' }),
    }),
  )
  expect(localStorage.getItem('portview.drawdownLimitPct')).toBe('23')
  unmount()
  setup({ ...report, preferences })
  await click('View checks')
  expect(screen.getByLabelText('Drawdown limit (%)')).toHaveProperty('value', '10.01')
  expect(screen.queryByText('View drawdown')).toBeNull()
})

it('keeps the previous limit on a failed save and reloads changes made elsewhere', async () => {
  const report = { ...base, drawdown: { ...base.drawdown!, decline_pct: '6.000000' } }
  const { fetch } = setup(report)
  await click('View checks')
  fireEvent.change(screen.getByLabelText('Drawdown limit (%)'), { target: { value: '6' } })
  fetch.mockRejectedValueOnce(new Error())
  await click('Apply')
  expect((await screen.findByRole('alert')).textContent).toMatch(/Could not reach/)
  expect(screen.getByText('No alerts')).toBeTruthy()
  fetch.mockResolvedValueOnce(Response.json({ ...base.preferences, drawdown_limit_pct: '6.00' }))
  await click('Apply')
  await screen.findByText('1 alert')
  fetch.mockResolvedValueOnce(Response.json(report))
  await click('Refresh dashboard')
  await screen.findByText('No alerts')
  expect(screen.getByLabelText('Drawdown limit (%)')).toHaveProperty('value', '10')
})

it('keeps shared account changes temporary and hides personal controls', async () => {
  const { fetch } = setup({
    ...base,
    preferences: {
      ...base.preferences,
      can_manage: false,
      email_available: false,
      email_kinds: [],
    },
    drawdown: { ...base.drawdown!, decline_pct: '6.000000' },
  })
  await click('View checks')
  fireEvent.change(screen.getByLabelText('Drawdown limit (%)'), { target: { value: '6' } })
  await click('Apply')
  expect(await screen.findByText('1 alert')).toBeTruthy()
  expect(screen.getByText(/until you leave/)).toBeTruthy()
  expect(screen.queryByText('Health alert history')).toBeNull()
  expect(screen.queryByText('Manage health alert emails')).toBeNull()
  expect(fetch).toHaveBeenCalledOnce()
})

it('offers a retry instead of claiming there are no alerts after a network error', async () => {
  const fetch = vi
    .fn<typeof window.fetch>()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(Response.json(base))
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter>
      <PortfolioHealth onRefresh={vi.fn()} />
    </MemoryRouter>,
  )
  await screen.findByText(/Could not check portfolio health/)
  expect(screen.queryByText('No alerts')).toBeNull()
  await click('Try again')
  expect(await screen.findByText('No alerts')).toBeTruthy()
})
