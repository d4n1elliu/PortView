// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Holding, PortfolioHistoryPoint, PortfolioPerformance } from '../api/types'
import { AuthContext } from '../lib/auth'
import { ROUTES } from '../routes'
import { makeHolding, makeUnpricedHolding } from '../testing/holdings'
import DashboardPage from './DashboardPage'
import HoldingsPage from './HoldingsPage'

// Exercise the chart data and period picker without mounting ECharts in jsdom.
vi.mock('../components/Chart', () => ({
  default: ({ label }: { label: string }) => <div role="img" aria-label={label} />,
}))

afterEach(cleanup)

const closed = makeUnpricedHolding({
  quantity: '0.000000',
  average_cost: null,
  cost_basis: '0.00',
  realised_pnl: '10.00',
})

const history: PortfolioHistoryPoint[] = [
  { date: '2026-03-16', market_value: '100.00', cost_basis: '100.00', unrealised_pnl: '0.00' },
  { date: '2026-03-17', market_value: '0.00', cost_basis: '0.00', unrealised_pnl: '0.00' },
]

const performance: PortfolioPerformance = {
  as_of: '2026-03-17',
  benchmark: null,
  periods: [
    {
      period: 'inception',
      start_date: '2026-03-16',
      portfolio_return: '0.10',
      benchmark_return: null,
    },
  ],
  growth: [
    { date: '2026-03-16', portfolio: '1', benchmark: null },
    { date: '2026-03-17', portfolio: '1.1', benchmark: null },
  ],
}

function renderDashboard(holdings: Holding[], withHistory = false) {
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith('/holdings?include_closed=true')) return Response.json(holdings)
    if (url.endsWith('/portfolio/history')) return Response.json(withHistory ? history : [])
    if (url.endsWith('/portfolio/performance')) {
      return Response.json(
        withHistory ? performance : { as_of: null, benchmark: null, periods: [], growth: [] },
      )
    }
    throw new Error(`Unexpected request to ${url}`)
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={[ROUTES.dashboard]}>
      <AuthContext
        value={{
          state: { status: 'signedOut' },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <Routes>
          <Route path={ROUTES.dashboard} element={<DashboardPage />} />
          <Route path={ROUTES.holdings} element={<HoldingsPage />} />
        </Routes>
      </AuthContext>
    </MemoryRouter>,
  )
  return fetch
}

function stat(label: string) {
  return screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent
}

describe('Dashboard valuations', () => {
  it('keeps realised profit, returns and value history after the last sale', async () => {
    renderDashboard([closed], true)

    expect(await screen.findByText(/All positions are closed/)).toBeTruthy()
    expect(stat('Market value')).toBe('$0.00')
    expect(stat('Realised P&L')).toBe('+$10.00')
    expect(stat('Total P&L')).toBe('+$10.00')
    expect(stat('Unrealised return')).toBe('—')
    expect(await screen.findByRole('button', { name: /Since inception.*\+10\.0%/ })).toBeTruthy()
    expect(screen.getByRole('img', { name: /Portfolio return/ })).toBeTruthy()
    expect(await screen.findByRole('img', { name: /Market value and cost basis/ })).toBeTruthy()
    expect(screen.queryByText('Sector allocation')).toBeNull()
    expect(screen.queryByText('Unrealised P&L by holding')).toBeNull()
    expect(screen.queryByText('Import trades')).toBeNull()
  })

  it('shows net realised losses even if no prices were recorded before closing', async () => {
    renderDashboard([closed, { ...closed, ticker: 'TLS', realised_pnl: '-18.75' }])

    expect(await screen.findByText(/no price history to calculate returns/)).toBeTruthy()
    expect(await screen.findByText(/No historical valuations/)).toBeTruthy()
    expect(stat('Realised P&L')).toBe('-$8.75')
    expect(stat('Total P&L')).toBe('-$8.75')
  })

  it('opens Holdings with the closed positions visible and lets the user hide them again', async () => {
    renderDashboard([closed])

    fireEvent.click(await screen.findByRole('link', { name: 'View closed positions' }))

    expect(await screen.findByRole('link', { name: 'BHP' })).toBeTruthy()
    expect(stat('Market value')).toBe('$0.00')
    expect(stat('Realised P&L')).toBe('+$10.00')
    const toggle = screen.getByRole('checkbox', { name: 'Show closed positions (1)' })
    expect(toggle).toHaveProperty('checked', true)
    fireEvent.click(toggle)
    expect(await screen.findByText(/No open positions\./)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'BHP' })).toBeNull()
  })

  it('leaves the valuation unknown when open positions are waiting for prices', async () => {
    renderDashboard([closed, makeUnpricedHolding({ ticker: 'CBA' })], true)

    expect(await screen.findByText(/No open positions have a recorded price/)).toBeTruthy()
    expect(stat('Market value')).toBe('—')
    expect(stat('Unrealised P&L')).toBe('—')
    expect(stat('Realised P&L')).toBe('+$10.00')
    expect(stat('Total P&L')).toBe('—')
    expect(screen.queryByText(/All positions are closed/)).toBeNull()
    expect(screen.queryByRole('link', { name: 'View closed positions' })).toBeNull()
    expect(screen.queryByText('Sector allocation')).toBeNull()
    expect(await screen.findByRole('img', { name: /Portfolio return/ })).toBeTruthy()
  })

  it('keeps allocation and unrealised charts for priced positions after reopening', async () => {
    renderDashboard([
      closed,
      makeHolding({ ticker: 'CBA' }),
      makeUnpricedHolding({ ticker: 'TLS' }),
    ])

    expect(await screen.findByText('Sector allocation')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain(
      '1 open position without a stored price',
    )
    expect(screen.getByText('Unrealised P&L by holding')).toBeTruthy()
    expect(stat('Market value')).toBe('$4,500.00')
    expect(stat('Total P&L')).toBe('+$510.00')
    expect(screen.queryByText(/All positions are closed/)).toBeNull()
  })

  it('avoids combining currencies even after every position has closed', async () => {
    const fetch = renderDashboard([closed, { ...closed, ticker: 'XYZ', currency: 'USD' }])

    expect(await screen.findByText(/more than one currency/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'View closed positions' })).toBeTruthy()
    expect(screen.queryByText('Total P&L')).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('Dashboard trade warnings', () => {
  it('links to the affected securities even when no priced positions remain', async () => {
    renderDashboard([
      makeUnpricedHolding({ ticker: 'BHP', quantity: '0', oversold_quantity: '1.000000' }),
      makeUnpricedHolding({ ticker: 'TLS', quantity: '2', oversold_quantity: '0.000001' }),
      makeUnpricedHolding({ ticker: 'CBA' }),
    ])

    const warning = await screen.findByRole('status')
    expect(warning.textContent).toContain('1 unit oversold')
    expect(warning.textContent).toContain('0.000001 units oversold')
    expect(warning.textContent).not.toContain('CBA')
    expect(within(warning).getByRole('link', { name: 'BHP' }).getAttribute('href')).toBe(
      '/securities/BHP',
    )
    expect(screen.queryByText('Import trades')).toBeNull()
  })

  it('keeps the import prompt and shows no warning for a new portfolio', async () => {
    const fetch = renderDashboard([])

    expect(await screen.findByRole('link', { name: 'Import trades' })).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
