// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import * as holdingsApi from '../api/holdings'
import * as cashApi from '../features/cash/api'
import * as dashboard from '../features/dashboard/api'
import { defaultCharts } from '../features/dashboard/layout'
import type { Holding, PortfolioHistoryPoint, PortfolioPerformance } from '../api/types'
import { AuthContext } from '../lib/auth'
import { ROUTES } from '../routes'
import { makeHolding, makeUnpricedHolding } from '../testing/holdings'
import DashboardPage from './DashboardPage'
import HoldingsPage from './HoldingsPage'

// Exercise the chart data and period picker without mounting ECharts in jsdom.
vi.mock('../components/ui/Chart', () => ({
  default: ({ label }: { label: string }) => <div role="img" aria-label={label} />,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const layout: dashboard.Layout = {
  can_manage: true,
  welcome_dismissed: true,
  revision: 0,
  charts: defaultCharts,
  pin_limit: 4,
  pinned_ids: [],
  views: [],
}

const closed = makeUnpricedHolding({
  quantity: '0.000000',
  average_cost: null,
  cost_basis: '0.00',
  realised_pnl: '10.00',
})

const history: PortfolioHistoryPoint[] = [
  {
    date: '2026-03-16',
    currency: 'AUD',
    market_value: '100.00',
    cost_basis: '100.00',
    unrealised_pnl: '0.00',
  },
  {
    date: '2026-03-17',
    currency: 'AUD',
    market_value: '0.00',
    cost_basis: '0.00',
    unrealised_pnl: '0.00',
  },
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

function renderDashboard(
  holdings: Holding[],
  withHistory = false,
  pastHoldings?: Holding[],
  cash: cashApi.CashBalance[] = [],
  decline = '0',
  override?: (url: string) => Response | Promise<Response> | undefined,
) {
  const fetch = vi.fn(async (url: string) => {
    const response = override?.(url)
    if (response) return response
    if (url.endsWith('/dashboard/layout')) return Response.json(layout)
    if (url.endsWith('/watchlist')) return Response.json([])
    if (url.includes('/watchlist/alerts?')) return Response.json({ unread: 2 })
    if (url.endsWith('/portfolio/health'))
      return Response.json({
        as_of: '2026-03-17',
        preferences: {
          can_manage: true,
          email_available: true,
          email_kinds: [],
          drawdown_limit_pct: '10',
        },
        has_activity: holdings.length > 0 || cash.length > 0,
        alerts: [],
        unavailable: [],
        drawdown: withHistory
          ? { as_of: '2026-03-17', peak_date: '2026-03-16', decline_pct: decline }
          : null,
      })
    if (url.endsWith('/cash/balances')) return Response.json(cash)
    if (url.includes('/portfolio/value-history?')) {
      const params = new URL(url).searchParams
      const currency = params.get('currency')
      const balance = cash.find((item) => item.currency === currency)
      if (!balance) throw new Error('No cash in the requested currency')
      return Response.json({
        currency,
        period: params.get('period'),
        as_of: '2026-03-17',
        opening_value: '0.00',
        deposits: balance.deposits,
        withdrawals: balance.withdrawals,
        investment_change: '0.00',
        cash_incomplete_from: null,
        points: holdings.length
          ? []
          : [
              {
                date: '2026-03-17',
                holdings: '0.00',
                cash: balance.balance,
                total: balance.balance,
                net_deposits: balance.balance,
                deposits: balance.deposits,
                withdrawals: balance.withdrawals,
                stale: false,
              },
            ],
      })
    }
    if (url.endsWith('/holdings?include_closed=true')) return Response.json(holdings)
    if (pastHoldings && url.endsWith('/holdings?include_closed=true&as_of=2026-11-06')) {
      return Response.json(pastHoldings)
    }
    if (url.endsWith('/portfolio/performance?basis=total'))
      return Response.json({ ...performance, attribution: {} })
    if (url.endsWith('/portfolio/risk?basis=total&period=inception'))
      return Response.json({ basis: 'total', period: 'inception', portfolio: null })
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
    <MemoryRouter initialEntries={[pastHoldings ? ROUTES.holdings : ROUTES.dashboard]}>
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

async function checkSummaryRequests(calls: [string][]) {
  await waitFor(() => expect(calls.some(([url]) => url.endsWith('/cash/balances'))).toBe(true))
  expect(calls.some(([url]) => url.endsWith('/portfolio/health'))).toBe(true)
  expect(calls.some(([url]) => /\/portfolio\/(performance|history|risk)/.test(url))).toBe(false)
}

function stat(label: string) {
  return screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent
}

function pauseRequests() {
  let resume!: () => void
  const pending = new Promise<void>((resolve) => {
    resume = resolve
  })
  return { pending, resume }
}

const cashBalance: cashApi.CashBalance = {
  currency: 'AUD',
  balance: '120.00',
  deposits: '4200.00',
  withdrawals: '100.00',
  trade_cash: '-4000.00',
  income: '20.00',
  first_shortfall_on: null,
  oversold: false,
}

describe.each(['Dashboard', 'Holdings'])('%s response recovery', (page) => {
  it.each(['', '{bad', 'null', '{}'])(
    'retries an unusable holdings response (%j) and accepts an empty list',
    async (body) => {
      let attempts = 0
      const openHoldings = page === 'Holdings'
      renderDashboard([], false, openHoldings ? [] : undefined, [], '0', (url) => {
        if (url.includes('/holdings?') && ++attempts === 1) return new Response(body)
      })

      const empty = openHoldings ? /No positions yet/ : /No trades yet/
      await screen.findByText(/PortView returned an invalid response/)
      expect(screen.queryByText(empty)).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await screen.findByText(empty)
      expect(attempts).toBe(2)
      expect(screen.queryByText('Try again')).toBeNull()
    },
  )
})

describe('Cash on the dashboard', () => {
  it('loads health and cash in parallel but never shows a cash-only total while holdings are pending', async () => {
    const { pending, resume } = pauseRequests()
    const fetch = renderDashboard([makeHolding()], false, undefined, [cashBalance], '0', (url) =>
      url.includes('/holdings?') ? pending.then(() => Response.json([makeHolding()])) : undefined,
    )
    await checkSummaryRequests(fetch.mock.calls)
    await screen.findByRole('link', { name: '2 unread price alerts' })
    expect(screen.getByText('Loading dashboard…')).toBeTruthy()
    expect(screen.queryByText('Portfolio value (AUD)')).toBeNull()
    expect(screen.queryByText(/No trades yet/)).toBeNull()
    expect(screen.queryByText('View checks')).toBeNull()
    resume()
    await screen.findByText('View checks')
    expect(stat('Portfolio value (AUD)')).toBe('$4,620.00')
    expect(screen.queryByText('Loading dashboard…')).toBeNull()
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/portfolio/health'))).toHaveLength(1)
  })

  it('keeps priced holdings usable while cash is delayed without implying a zero balance', async () => {
    const { pending, resume } = pauseRequests()
    renderDashboard([makeHolding()], false, undefined, [cashBalance], '0', (url) =>
      url.endsWith('/cash/balances') ? pending.then(() => Response.json([cashBalance])) : undefined,
    )
    await screen.findByText('Loading cash…')
    expect(stat('Market value')).toBe('$4,500.00')
    expect(screen.queryByText('Cash balance')).toBeNull()
    expect(screen.queryByText('Portfolio value (AUD)')).toBeNull()
    resume()
    await screen.findByText('Portfolio mix')
    expect(stat('Portfolio value (AUD)')).toBe('$4,620.00')
    expect(screen.queryByText('Loading cash…')).toBeNull()
  })

  it('keeps the loading summary until cash settles for a portfolio without trades', async () => {
    const { pending, resume } = pauseRequests()
    renderDashboard([], false, undefined, [], '0', (url) =>
      url.endsWith('/cash/balances') ? pending.then(() => Response.json([])) : undefined,
    )
    await screen.findByRole('link', { name: '2 unread price alerts' })
    expect(screen.getByText('Loading dashboard…')).toBeTruthy()
    expect(screen.queryByText('No trades yet.')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Portfolio health' })).toBeNull()
    resume()
    await screen.findByText('No trades yet.')
    expect(screen.getByRole('heading', { name: 'Portfolio health' })).toBeTruthy()
    expect(screen.queryByText('Loading dashboard…')).toBeNull()
  })

  it('loads value history for a cash-only portfolio before the first trade', async () => {
    const fetch = renderDashboard([], false, undefined, [
      {
        ...cashBalance,
        deposits: '120.00',
        withdrawals: '0.00',
        trade_cash: '0.00',
        income: '0.00',
      },
    ])
    expect(await screen.findByText('Portfolio value over time')).toBeTruthy()
    expect(await screen.findByRole('table', { name: /Portfolio values/ })).toBeTruthy()
    expect(stat('Closing value')).toBe('$120.00')
    expect(screen.queryByRole('heading', { name: 'Portfolio mix' })).toBeNull()
    expect(
      fetch.mock.calls.some(([url]) =>
        url.endsWith('/portfolio/value-history?currency=AUD&period=inception'),
      ),
    ).toBe(true)
    expect(screen.queryByText('Holdings value and cost basis')).toBeNull()
  })

  it('adds the balance once while keeping income and deposits separate from market value', async () => {
    renderDashboard([makeHolding({ cash_income: '20.00' })], false, undefined, [cashBalance])
    await screen.findByText('Cash balance')
    expect(stat('Cash balance')).toBe('$120.00')
    expect(stat('Net deposits')).toBe('$4,100.00')
    expect(stat('Portfolio value (AUD)')).toBe('$4,620.00')
    expect(stat('Total P&L')).toBe('+$520.00')
    expect(screen.getByText('View cash activity').getAttribute('href')).toBe('/cash')
    expect(screen.getByRole('link', { name: 'Portfolio statement' }).getAttribute('href')).toBe(
      ROUTES.statement,
    )
    expect(screen.getByRole('link', { name: 'Portfolio reports' }).getAttribute('href')).toBe(
      ROUTES.reports,
    )
  })

  it('keeps cash-only totals separate from another currency', async () => {
    renderDashboard([makeHolding()], false, undefined, [
      cashBalance,
      {
        ...cashBalance,
        currency: 'USD',
        balance: '45.00',
        trade_cash: '0.00',
        deposits: '45.00',
        withdrawals: '0.00',
        income: '0.00',
      },
    ])
    await screen.findByText('Portfolio value (USD)')
    expect(stat('Portfolio value (AUD)')).toBe('$4,620.00')
    expect(stat('Portfolio value (USD)')).toBe('USD\u00a045.00')
    const usd = screen.getByRole('region', { name: 'USD portfolio value' })
    expect(within(usd).queryByText('Portfolio mix')).toBeNull()
    expect(screen.getByText('Total P&L').compareDocumentPosition(usd)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('keeps the cash balance visible when a missing quote prevents a full valuation', async () => {
    renderDashboard([makeUnpricedHolding()], false, undefined, [cashBalance])
    await screen.findByText('Cash balance')
    expect(stat('Cash balance')).toBe('$120.00')
    expect(stat('Portfolio value (AUD)')).toBe('—')
    expect(screen.getByText(/needs a price/)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Portfolio mix' })).toBeNull()
  })

  it.each([{ first_shortfall_on: '2026-02-02' }, { oversold: true }])(
    'withholds unreliable cash and portfolio totals for %o',
    async (problem) => {
      renderDashboard([makeHolding()], false, undefined, [{ ...cashBalance, ...problem }])
      expect(await screen.findByText(/cash history is incomplete/)).toBeTruthy()
      expect(screen.queryByText('Cash balance')).toBeNull()
      expect(screen.queryByText('Portfolio value (AUD)')).toBeNull()
      expect(screen.queryByText('Portfolio mix')).toBeNull()
      expect(stat('Market value')).toBe('$4,500.00')
    },
  )
})

describe('Dashboard portfolio mix', () => {
  it('ranks open positions by value, groups the remainder and counts cash once', async () => {
    const fetch = renderDashboard(
      [
        closed,
        makeHolding({ ticker: 'WES', market_value: '79.99' }),
        makeHolding({ ticker: 'CBA', market_value: '400.00' }),
        makeHolding({ ticker: 'VAS', market_value: '150.00' }),
        makeHolding({ ticker: 'TLS', market_value: '50.01' }),
        makeHolding({ ticker: 'WOW', market_value: '200.00' }),
      ],
      false,
      undefined,
      [cashBalance],
    )
    const panel = within(await screen.findByRole('region', { name: 'AUD portfolio value' }))
    const list = panel.getByRole('list', { name: 'AUD share of portfolio value' })
    const lines = () =>
      within(list)
        .getAllByRole('listitem')
        .map((row) => row.textContent)
    expect(stat('Portfolio value (AUD)')).toBe('$1,000.00')
    expect(lines()).toEqual(['Holdings $880.00 88.0%', 'Cash $120.00 12.0%'])
    const positions = panel.getByRole('button', { name: 'Positions' })
    fireEvent.click(positions)
    expect(positions.getAttribute('aria-pressed')).toBe('true')
    expect(lines()).toEqual([
      'CBA $400.00 40.0%',
      'WOW $200.00 20.0%',
      'VAS $150.00 15.0%',
      'Other (2) $130.00 13.0%',
      'Cash $120.00 12.0%',
    ])
    expect(panel.getByRole('link', { name: 'CBA' }).getAttribute('href')).toBe('/securities/CBA')
    fireEvent.click(panel.getByRole('button', { name: 'Assets' }))
    expect(positions.getAttribute('aria-pressed')).toBe('false')
    expect(lines()).toEqual(['Holdings $880.00 88.0%', 'Cash $120.00 12.0%'])
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/cash/balances'))).toHaveLength(1)
    expect(fetch.mock.calls.filter(([url]) => url.includes('/holdings?'))).toHaveLength(1)
  })

  it('keeps the value, percentages and selected view independent for each currency', async () => {
    renderDashboard(
      [
        makeHolding({ ticker: 'TLS', market_value: '360.00', price_status: 'stale' }),
        makeHolding({ ticker: 'XYZ', market_value: '40.00', currency: 'USD' }),
      ],
      false,
      undefined,
      [cashBalance, { ...cashBalance, currency: 'USD', balance: '60.00' }],
    )
    const aud = within(await screen.findByRole('region', { name: 'AUD portfolio value' }))
    const usd = within(screen.getByRole('region', { name: 'USD portfolio value' }))
    fireEvent.click(aud.getByRole('button', { name: 'Positions' }))
    expect(stat('Portfolio value (AUD)')).toBe('$480.00')
    expect(stat('Portfolio value (USD)')).toBe('USD\u00a0100.00')
    expect(aud.getByText('Includes stale prices')).toBeTruthy()
    expect(aud.getByText('View cash activity').getAttribute('href')).toBe('/cash?currency=AUD')
    expect(usd.getByText('View cash activity').getAttribute('href')).toBe('/cash?currency=USD')
    expect(aud.getByRole('list').textContent).toContain('TLS $360.00 75.0%')
    expect(usd.getByRole('list').textContent).toContain('Holdings USD\u00a040.00 40.0%')
    expect(usd.getByRole('button', { name: 'Assets' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('Total P&L')).toBeNull()
  })

  it('does not turn a partial valuation into percentages', async () => {
    renderDashboard([makeHolding(), makeUnpricedHolding({ ticker: 'CBA' })], false, undefined, [
      cashBalance,
    ])
    await screen.findByText(/needs a price/)
    expect(stat('Portfolio value (AUD)')).toBe('—')
    expect(stat('Market value (partial)')).toBe('$4,500.00')
    expect(screen.queryByText('Portfolio mix')).toBeNull()
  })

  it('shows a zero total without dividing by it', async () => {
    renderDashboard([makeHolding({ market_value: '0.00' })], false, undefined, [
      { ...cashBalance, balance: '0.00' },
    ])
    await screen.findByText('Portfolio value (AUD)')
    expect(stat('Portfolio value (AUD)')).toBe('$0.00')
    expect(screen.queryByText('Portfolio mix')).toBeNull()
  })

  it('keeps holdings visible when cash fails and restores the mix after retry', async () => {
    vi.spyOn(cashApi, 'getCashBalances').mockRejectedValueOnce(new Error('Balances offline'))
    const fetch = renderDashboard([makeHolding()], false, undefined, [cashBalance])
    await screen.findByText(/Could not load cash/)
    expect(stat('Market value')).toBe('$4,500.00')
    expect(screen.queryByText('Portfolio mix')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByText('Portfolio mix')
    expect(stat('Portfolio value (AUD)')).toBe('$4,620.00')
    expect(fetch.mock.calls.filter(([url]) => url.includes('/holdings?'))).toHaveLength(1)
  })

  it('never presents a cash-only value before holdings load and refreshes both on retry', async () => {
    vi.spyOn(holdingsApi, 'listHoldings').mockRejectedValueOnce(new Error('Holdings offline'))
    const fetch = renderDashboard([makeHolding()], false, undefined, [cashBalance])
    await screen.findByText('Holdings offline')
    const cashRequests = () => fetch.mock.calls.filter(([url]) => url.endsWith('/cash/balances'))
    expect(cashRequests()).toHaveLength(1)
    expect(screen.queryByText('Portfolio value (AUD)')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByText('Portfolio mix')
    expect(cashRequests()).toHaveLength(2)
    expect(stat('Portfolio value (AUD)')).toBe('$4,620.00')
  })
})

it('refreshes personal price targets with the rest of the dashboard', async () => {
  const fetch = renderDashboard([makeHolding()], true, undefined, [], '12.5')
  const link = await screen.findByRole('link', { name: '2 unread price alerts' })
  expect(link.getAttribute('href')).toBe('/watchlist/alerts?unread=1')
  fireEvent.click(await screen.findByRole('button', { name: 'View alerts' }))
  const requests = () => fetch.mock.calls.filter(([url]) => url.endsWith('/watchlist')).length
  const before = requests()
  expect(before).toBeGreaterThan(0)
  fireEvent.click(screen.getByRole('button', { name: 'Refresh dashboard' }))
  await waitFor(() => expect(requests()).toBeGreaterThan(before))
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([url]) => url.endsWith('/cash/balances')).length,
    ).toBeGreaterThan(1),
  )
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([url]) => url.includes('/watchlist/alerts?')).length,
    ).toBeGreaterThan(1),
  )
})

it('opens total return risk since inception from a drawdown alert', async () => {
  const fetch = renderDashboard([makeHolding()], true, undefined, [], '12.5')
  fireEvent.click(await screen.findByRole('button', { name: 'View alerts' }))
  fireEvent.click(await screen.findByRole('link', { name: 'View drawdown' }))
  await waitFor(() =>
    expect(
      fetch.mock.calls.some(([url]) =>
        url.endsWith('/portfolio/risk?basis=total&period=inception'),
      ),
    ).toBe(true),
  )
  expect(screen.getByRole('button', { name: 'Risk & drawdown' }).getAttribute('aria-pressed')).toBe(
    'true',
  )
  expect(screen.getByRole('button', { name: 'Total return' }).getAttribute('aria-pressed')).toBe(
    'true',
  )
  expect(document.activeElement?.id).toBe('drawdown')
})

describe('Dashboard valuations', () => {
  it.each([
    ['10.00', '10.01', '0.01', '+$0.01', '$100.01'],
    ['10.01', '10.00', '-0.01', '-$0.01', '$99.99'],
  ])(
    'keeps posted P&L when cost is %s and market value is %s',
    async (cost, value, gain, expected, total) => {
      renderDashboard(
        [
          makeHolding({
            quantity: '1',
            cost_basis: cost,
            market_value: value,
            unrealised_pnl: gain,
          }),
        ],
        false,
        undefined,
        [
          {
            ...cashBalance,
            deposits: '100.00',
            withdrawals: '0.00',
            trade_cash: '-' + cost,
            income: '0.00',
            balance: (100 - Number(cost)).toFixed(2),
          },
        ],
      )
      await screen.findByText('Cash balance')
      expect(stat('Net deposits')).toBe('$100.00')
      expect(stat('Portfolio value (AUD)')).toBe(total)
      expect(stat('Unrealised P&L')).toBe(expected)
      expect(stat('Total P&L')).toBe(expected)
    },
  )

  it('includes cash received on closed and open holdings exactly once', async () => {
    renderDashboard([
      makeHolding({ ticker: 'TLS', cash_income: '12.45' }),
      { ...closed, cash_income: '7.80' },
    ])
    expect(await screen.findByText('Cash income')).toBeTruthy()
    expect(stat('Cash income')).toBe('$20.25')
    expect(stat('Market value')).toBe('$4,500.00')
    expect(stat('Realised P&L')).toBe('+$10.00')
    expect(stat('Total P&L')).toBe('+$530.25')
  })

  it('keeps realised profit, returns and value history after the last sale', async () => {
    renderDashboard([closed], true)

    expect(await screen.findByText(/All positions are closed/)).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Market data' })).toBeNull()
    expect(stat('Market value')).toBe('$0.00')
    expect(stat('Realised P&L')).toBe('+$10.00')
    expect(stat('Total P&L')).toBe('+$10.00')
    expect(stat('Unrealised return')).toBe('—')
    expect(await screen.findByRole('button', { name: /Since inception.*\+10\.0%/ })).toBeTruthy()
    expect(screen.getByRole('img', { name: /Portfolio return/ })).toBeTruthy()
    expect(await screen.findByRole('img', { name: /Market value and cost basis/ })).toBeTruthy()
    expect(screen.queryByText('Sector allocation')).toBeNull()
    expect(screen.queryByText('Unrealised P&L by holding')).toBeNull()
    expect(screen.queryByText('Review portfolio setup')).toBeNull()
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
    const summary = within(screen.getByRole('region', { name: 'AUD holdings summary' }))
    expect(summary.getByText('Market value').nextElementSibling?.textContent).toBe('$0.00')
    expect(summary.getByText('Realised P&L').nextElementSibling?.textContent).toBe('+$10.00')
    const toggle = screen.getByRole('checkbox', { name: 'Show closed positions (1)' })
    expect(toggle).toHaveProperty('checked', true)
    fireEvent.click(toggle)
    expect(await screen.findByText(/No open positions\./)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'BHP' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'View closed positions' }))
    expect(await screen.findByRole('link', { name: 'BHP' })).toBeTruthy()
    expect(toggle).toHaveProperty('checked', true)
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
    const data = screen.getByRole('region', { name: 'Market data' })
    expect(data.textContent).toContain('1 of 2 open positions priced')
    expect(data.textContent).toContain('Partial valuation')
    expect(within(data).getByRole('link', { name: 'TLS' }).getAttribute('href')).toBe(
      '/securities/TLS',
    )
    expect(screen.getByText('Unrealised P&L by holding')).toBeTruthy()
    expect(stat('Market value (partial)')).toBe('$4,500.00')
    expect(stat('Unrealised P&L (partial)')).toBe('+$500.00')
    expect(stat('Realised P&L')).toBe('+$10.00')
    expect(stat('Total P&L')).toBe('—')
    expect(screen.queryByText(/All positions are closed/)).toBeNull()
  })

  it('identifies an old close alongside a current one without discarding its value', async () => {
    renderDashboard([
      makeHolding({ price_date: '2026-11-06', price_status: 'stale' }),
      makeHolding({ ticker: 'CBA' }),
    ])
    const data = await screen.findByRole('region', { name: 'Market data' })
    expect(data.textContent).toContain('Stale prices')
    expect(data.textContent).toContain('2 of 2 open positions priced')
    expect(data.textContent).toContain('BHP · 06 Nov 2026')
    expect(within(data).getByRole('link', { name: 'BHP' }).getAttribute('href')).toBe(
      '/securities/BHP',
    )
    expect(within(data).queryByRole('link', { name: 'CBA' })).toBeNull()
    expect(stat('Market value')).toBe('$9,000.00')
    expect(stat('Total P&L')).toBe('+$1,000.00')
  })

  it('lets users expand a long list of affected tickers', async () => {
    const tickers = ['BHP', 'CBA', 'TLS', 'WES', 'VAS', 'WOW']
    renderDashboard(tickers.map((ticker) => makeUnpricedHolding({ ticker })))

    const data = within(await screen.findByRole('region', { name: 'Market data' }))
    const summary = data.getByText('Review 6 affected positions')
    expect(summary.closest('details')?.open).toBe(false)
    fireEvent.click(summary)
    expect(summary.closest('details')?.open).toBe(true)
    expect(data.getAllByRole('link').map((link) => link.textContent)).toEqual(tickers)
  })

  it('avoids combining currencies even after every position has closed', async () => {
    const fetch = renderDashboard([closed, { ...closed, ticker: 'XYZ', currency: 'USD' }])

    expect(await screen.findByText(/more than one currency/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'View closed positions' })).toBeTruthy()
    expect(screen.queryByText('Total P&L')).toBeNull()
    await checkSummaryRequests(fetch.mock.calls)
  })
})

describe('Holdings price coverage', () => {
  it('updates coverage for the visible positions and the selected historical date', async () => {
    renderDashboard(
      [
        makeHolding({ ticker: 'TLS', price_status: 'stale', price_date: '2026-11-06' }),
        makeUnpricedHolding({ ticker: 'CBA' }),
      ],
      false,
      [makeHolding({ ticker: 'TLS', price_date: '2026-11-06' })],
    )
    expect(await screen.findByText('Partial valuation')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Table' }))
    const table = within(screen.getByRole('table'))
    expect(table.getByText('Stale')).toBeTruthy()
    expect(table.getByText('06 Nov 2026')).toBeTruthy()
    expect(table.getByText('Missing')).toBeTruthy()
    expect(stat('Market value (partial)')).toBe('$4,500.00')
    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'CBA' } })
    expect(screen.getByText('No prices')).toBeTruthy()
    expect(stat('Market value')).toBe('—')
    fireEvent.change(search, { target: { value: 'TLS' } })
    expect(screen.getByText('Stale prices')).toBeTruthy()
    expect(stat('Market value')).toBe('$4,500.00')
    fireEvent.change(screen.getByLabelText('As at'), { target: { value: '2026-11-06' } })
    expect(await screen.findByText('Up to date')).toBeTruthy()
    expect(screen.queryByText('Stale prices')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Back to today' }))
    expect(await screen.findByText('Stale prices')).toBeTruthy()
  })
})

describe('Dashboard trade warnings', () => {
  it('withholds total P&L for an oversale even after every position closes', async () => {
    renderDashboard([{ ...closed, oversold_quantity: '1.000000' }])
    expect(await screen.findByText(/Total P&L is unavailable/)).toBeTruthy()
    expect(stat('Total P&L')).toBe('—')
  })

  it('links to the affected securities even when no priced positions remain', async () => {
    renderDashboard([
      makeUnpricedHolding({ ticker: 'BHP', quantity: '0', oversold_quantity: '1.000000' }),
      makeUnpricedHolding({ ticker: 'TLS', quantity: '2', oversold_quantity: '0.000001' }),
      makeUnpricedHolding({ ticker: 'CBA' }),
    ])

    await screen.findByText(/Some sales exceeded/)
    const warning = screen.getByRole('status')
    expect(warning.textContent).toContain('1 unit oversold')
    expect(warning.textContent).toContain('0.000001 units oversold')
    expect(warning.textContent).not.toContain('CBA')
    expect(within(warning).getByRole('link', { name: 'BHP' }).getAttribute('href')).toBe(
      '/securities/BHP',
    )
    expect(screen.queryByText('Review portfolio setup')).toBeNull()
  })

  it('puts a single setup guide before the empty cards on a first visit', async () => {
    vi.spyOn(dashboard, 'getLayout').mockResolvedValue({ ...layout, welcome_dismissed: false })
    renderDashboard([])

    const guide = await screen.findByRole('link', { name: 'Open setup guide' })
    expect(guide.getAttribute('href')).toBe(ROUTES.gettingStarted)
    expect(screen.queryByText('Review portfolio setup')).toBeNull()
    await screen.findByRole('heading', { name: 'Portfolio health' })
    for (const name of ['No trades yet.', 'Portfolio health']) {
      expect(guide.compareDocumentPosition(screen.getByRole('heading', { name }))).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      )
    }
  })

  it('keeps the cash balance ahead of the guide until the first trade', async () => {
    vi.spyOn(dashboard, 'getLayout').mockResolvedValue({ ...layout, welcome_dismissed: false })
    renderDashboard([], false, undefined, [cashBalance])

    const guide = await screen.findByRole('link', { name: 'Open setup guide' })
    expect(screen.getByText('Cash balance').compareDocumentPosition(guide)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(guide.compareDocumentPosition(screen.getByText('No trades yet.'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('keeps the welcome below portfolio health when a trade exists', async () => {
    vi.spyOn(dashboard, 'getLayout').mockResolvedValue({ ...layout, welcome_dismissed: false })
    renderDashboard([makeHolding()])

    const guide = await screen.findByRole('link', { name: 'Open setup guide' })
    const health = await screen.findByRole('heading', { name: 'Portfolio health' })
    expect(health.compareDocumentPosition(guide)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('keeps the guide accessible on an empty portfolio after dismissing the welcome', async () => {
    const fetch = renderDashboard([])

    const guide = await screen.findByRole('link', { name: 'Review portfolio setup' })
    expect(guide.getAttribute('href')).toBe(ROUTES.gettingStarted)
    expect(screen.queryByText('Welcome to PortView')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    await checkSummaryRequests(fetch.mock.calls)
  })
})

describe('Personal dashboard layout', () => {
  it('jumps to the available charts in saved order without changing preferences or refetching', async () => {
    vi.spyOn(dashboard, 'getLayout').mockResolvedValue({
      ...layout,
      charts: ['sector_allocation', 'holdings_history', 'value_history', 'unrealised_pnl'],
    })
    const save = vi.spyOn(dashboard, 'saveLayout')
    const fetch = renderDashboard([makeHolding()], true)
    await screen.findByRole('img', { name: /Market value and cost basis/ })
    const requests = fetch.mock.calls.length
    const jump = screen.getByRole('button', { name: 'Jump to dashboard section' })
    fireEvent.click(jump)
    const menu = screen.getByRole('navigation', { name: 'Dashboard sections' })
    expect(
      within(menu)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      'Portfolio health',
      'Market data',
      'Sector allocation',
      'Holdings value and cost basis',
      'Unrealised P&L by holding',
    ])
    fireEvent.click(within(menu).getByRole('button', { name: 'Sector allocation' }))
    expect(jump.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Sector allocation' }))
    expect(fetch).toHaveBeenCalledTimes(requests)
    expect(save).not.toHaveBeenCalled()
  })

  it('offers only health and value history for a cash-only account', async () => {
    renderDashboard([], false, undefined, [cashBalance])
    await screen.findByText('Valuations by date')
    fireEvent.click(screen.getByRole('button', { name: 'Jump to dashboard section' }))
    const menu = screen.getByRole('navigation', { name: 'Dashboard sections' })
    expect(
      within(menu)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Portfolio health', 'Portfolio value over time'])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Jump to dashboard section' }),
    )
  })

  it('keeps report links available while alerts and personal controls are pending', async () => {
    const { pending, resume } = pauseRequests()
    renderDashboard([makeHolding()], false, undefined, [], '0', (url) => {
      if (url.includes('/watchlist/alerts?'))
        return pending.then(() => Response.json({ unread: 2 }))
      if (url.endsWith('/dashboard/layout')) return pending.then(() => Response.json(layout))
    })
    await screen.findByText('Total P&L')
    const reports = screen.getByRole('link', { name: 'Portfolio reports' })
    const statement = screen.getByRole('link', { name: 'Portfolio statement' })
    expect(screen.queryByRole('button', { name: 'Customise dashboard' })).toBeNull()
    expect(screen.queryByRole('link', { name: /unread price/ })).toBeNull()
    reports.focus()
    resume()
    await screen.findByRole('button', { name: 'Customise dashboard' })
    await screen.findByRole('link', { name: '2 unread price alerts' })
    expect(document.activeElement).toBe(reports)
    expect(screen.getByRole('link', { name: 'Portfolio statement' })).toBe(statement)
  })

  it('keeps health, stale prices and cash visible and skips hidden chart requests', async () => {
    vi.spyOn(dashboard, 'getLayout').mockResolvedValue({ ...layout, charts: [] })
    const fetch = renderDashboard([makeHolding({ price_status: 'stale' })], true, undefined, [
      cashBalance,
    ])
    await screen.findByText('Cash balance')
    expect(screen.getByRole('region', { name: 'Portfolio health' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Market data' }).textContent).toContain('Stale')
    expect(stat('Market value')).toBe('$4,500.00')
    expect(screen.queryByText('Sector allocation')).toBeNull()
    expect(screen.queryByText('Unrealised P&L by holding')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Jump to dashboard section' }))
    const menu = screen.getByRole('navigation', { name: 'Dashboard sections' })
    expect(
      within(menu)
        .getAllByRole('button')
        .map((item) => item.textContent),
    ).toEqual(['Portfolio health', 'Market data'])
    expect(
      fetch.mock.calls.some(([url]) =>
        /\/portfolio\/(performance|history|risk|value-history)/.test(url),
      ),
    ).toBe(false)
  })

  it('loads summaries while waiting for a layout and then renders only those charts in order', async () => {
    let finish!: (value: dashboard.Layout) => void
    vi.spyOn(dashboard, 'getLayout').mockReturnValue(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const fetch = renderDashboard([makeHolding()], true)
    await screen.findByText('Total P&L')
    expect(screen.getByText('Loading dashboard layout…')).toBeTruthy()
    await checkSummaryRequests(fetch.mock.calls)
    finish({ ...layout, charts: ['unrealised_pnl', 'sector_allocation'] })
    await screen.findByText('Sector allocation')
    const headings = screen.getAllByRole('heading').map((el) => el.textContent)
    expect(headings.slice(-2)).toEqual(['Unrealised P&L by holding', 'Sector allocation'])
    await checkSummaryRequests(fetch.mock.calls)
  })

  it('temporarily reveals hidden performance when opening a drawdown link without saving', async () => {
    vi.spyOn(dashboard, 'getLayout').mockResolvedValue({ ...layout, charts: [] })
    const update = vi.spyOn(dashboard, 'saveLayout')
    const fetch = renderDashboard([makeHolding()], true, undefined, [], '12.5')
    fireEvent.click(await screen.findByRole('button', { name: 'View alerts' }))
    expect(screen.queryByRole('heading', { name: 'Performance' })).toBeNull()
    fireEvent.click(await screen.findByRole('link', { name: 'View drawdown' }))
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(([url]) =>
          url.endsWith('/portfolio/risk?basis=total&period=inception'),
        ),
      ).toBe(true),
    )
    expect(screen.getByText(/Your saved layout is unchanged/)).toBeTruthy()
    expect(document.activeElement?.id).toBe('drawdown')
    expect(update).not.toHaveBeenCalled()
  })

  it('falls back to default charts and reloads only the layout after a failed request', async () => {
    const load = vi
      .spyOn(dashboard, 'getLayout')
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValue({ ...layout, charts: ['sector_allocation'] })
    const fetch = renderDashboard([makeHolding()], true)
    await screen.findByText(/Using the default dashboard/)
    expect(await screen.findByText('Performance')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Customise dashboard' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('button', { name: 'Customise dashboard' })
    expect(screen.queryByText('Performance')).toBeNull()
    expect(screen.getByText('Sector allocation')).toBeTruthy()
    expect(load).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls.filter(([url]) => url.includes('/holdings?'))).toHaveLength(1)
  })

  it('keeps account shortcuts separate from the controls for shared accounts', async () => {
    vi.spyOn(dashboard, 'getLayout').mockResolvedValue({ ...layout, can_manage: false })
    renderDashboard([makeHolding()])
    await screen.findByText('Sector allocation')
    expect(screen.queryByRole('button', { name: 'Customise dashboard' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Pinned views' })).toBeNull()
  })
})
