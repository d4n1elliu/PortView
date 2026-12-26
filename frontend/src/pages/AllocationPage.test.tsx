// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { AllocationReport } from '../api/allocation'
import type { User } from '../api/types'
import { AuthContext } from '../lib/auth'
import { formatCurrency } from '../lib/format'
import AllocationPage from './AllocationPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const initial: AllocationReport = {
  as_of: '2026-03-03',
  currencies: ['AUD', 'USD'],
  tickers: ['BHP', 'VAS'],
  plan: {
    currency: 'AUD',
    revision: 0,
    targets: [],
    drift_limit_pp: '5',
    concentration_limit_pct: '25',
  },
  saved_by: null,
  saved_at: null,
  total_value: '1000.00',
  warnings: [],
  simulation: null,
  rows: [
    {
      ticker: 'BHP',
      sector: 'Materials',
      quantity: '80',
      price: '10.00',
      price_date: '2026-03-03',
      price_status: 'current',
      value: '800.00',
      weight_pct: '80.00',
      target_pct: null,
      drift_pp: null,
      outside_limit: false,
      concentrated: true,
    },
    {
      ticker: null,
      sector: null,
      quantity: null,
      price: null,
      price_date: null,
      price_status: null,
      value: '200.00',
      weight_pct: '20.00',
      target_pct: null,
      drift_pp: null,
      outside_limit: false,
      concentrated: false,
    },
  ],
}

const draft: AllocationReport = {
  ...initial,
  plan: {
    ...initial.plan,
    targets: [
      { ticker: 'BHP', percent: '60' },
      { ticker: 'VAS', percent: '30' },
    ],
  },
  rows: [
    { ...initial.rows[0], target_pct: '60', drift_pp: '20', outside_limit: true },
    {
      ...initial.rows[0],
      ticker: 'VAS',
      sector: 'Diversified',
      quantity: '0',
      price: '50',
      value: '0',
      weight_pct: '0',
      target_pct: '30',
      drift_pp: '-30',
      outside_limit: true,
      concentrated: false,
    },
    { ...initial.rows[1], target_pct: '10', drift_pp: '10', outside_limit: true },
  ],
  simulation: {
    trades: [
      {
        ticker: 'BHP',
        side: 'SELL',
        units: '20',
        price: '10',
        amount: '200',
        projected_value: '600',
        projected_pct: '60',
      },
      {
        ticker: 'VAS',
        side: 'BUY',
        units: '6',
        price: '50',
        amount: '300',
        projected_value: '300',
        projected_pct: '30',
      },
    ],
    purchases: '300',
    sales: '200',
    projected_cash: '100',
    cash_reserve: '100',
    projected_cash_pct: '10',
  },
}

function setup(manager = true, data = initial, path = '/allocation') {
  const user: User = {
    name: 'Test',
    email: 'user@example.com',
    role: manager ? 'portfolio_manager' : 'analyst',
    permissions: manager ? ['manage_targets'] : [],
    ai_enabled: false,
  }
  const fetch = vi.fn<typeof window.fetch>().mockResolvedValueOnce(Response.json(data))
  vi.stubGlobal('fetch', fetch)
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext
        value={{
          state: { status: 'signedIn', user },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <AllocationPage />
      </AuthContext>
    </MemoryRouter>,
  )
  return fetch
}

function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
async function click(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }))
}
async function tryScenario() {
  await click('Try a scenario')
  change('BHP (%)', '60')
  change('Add security', 'VAS')
  change('VAS (%)', '30')
  expect(screen.getByText('Cash target 10%')).toBeTruthy()
  await click('Preview rebalance')
  await screen.findByText('Unsaved preview')
}

it('previews drift and cash before saving exactly the reviewed targets', async () => {
  const fetch = setup()
  fetch.mockResolvedValueOnce(Response.json(draft)).mockResolvedValueOnce(
    Response.json(
      {
        ...draft,
        plan: { ...draft.plan, revision: 1 },
        saved_by: 'Test',
        saved_at: '2026-03-03T12:00:00Z',
      },
      { status: 201 },
    ),
  )
  await tryScenario()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1][0]).toMatch(/\/allocation\/preview$/)
  expect(JSON.parse(String(fetch.mock.calls[1][1]?.body))).toEqual(draft.plan)
  expect(screen.getByText('Concentrated')).toBeTruthy()
  expect(screen.getByText('+20.0 pp')).toBeTruthy()
  expect(screen.getByText('-30.0 pp')).toBeTruthy()
  expect(screen.getByText('Sell')).toBeTruthy()
  expect(screen.getByText('Buy')).toBeTruthy()
  expect(screen.getByText('$100.00 · 10%')).toBeTruthy()
  await click('Save targets')
  expect(await screen.findByText(/Saved by Test/)).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Audit history' }).getAttribute('href')).toBe(
    '/trades#audit',
  )
  expect(fetch.mock.calls[2][0]).toMatch(/\/allocation$/)
  expect(fetch.mock.calls[2][1]?.method).toBe('POST')
  expect(JSON.parse(String(fetch.mock.calls[2][1]?.body))).toEqual(draft.plan)
  expect(screen.queryByText('Save targets')).toBeNull()
})

it('lets analysts discard a preview without saving or mixing currencies', async () => {
  const fetch = setup(false)
  fetch.mockResolvedValueOnce(Response.json(draft)).mockResolvedValueOnce(
    Response.json({
      ...initial,
      plan: { ...initial.plan, currency: 'USD' },
      rows: [initial.rows[1]],
      total_value: '240.00',
      tickers: [],
    }),
  )
  await tryScenario()
  expect(screen.queryByText('Save targets')).toBeNull()
  expect((screen.getByLabelText('Currency') as HTMLSelectElement).disabled).toBe(true)
  await click('Discard preview')
  expect(screen.queryByText('Rebalance preview')).toBeNull()
  change('Currency', 'USD')
  expect(await screen.findByText(formatCurrency(240, 'USD').replace(/\s/g, ' '))).toBeTruthy()
  expect(screen.queryByText('BHP')).toBeNull()
  expect(fetch.mock.calls.map(([url]) => String(url).split('/allocation')[1])).toEqual([
    '?currency=AUD',
    '/preview',
    '?currency=USD',
  ])
})

it('keeps a stale preview visible until the user discards it and reloads', async () => {
  const fetch = setup()
  fetch
    .mockResolvedValueOnce(Response.json(draft))
    .mockResolvedValueOnce(Response.json({ detail: 'Targets changed.' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json(initial))
  await tryScenario()
  await click('Save targets')
  expect((await screen.findByRole('alert')).textContent).toContain('Targets changed.')
  expect(screen.getByText('Unsaved preview')).toBeTruthy()
  await click('Discard and reload')
  await screen.findByText('Try a scenario')
  expect(screen.queryByText('Unsaved preview')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(4)
})

it('rejects weights over 100% without a network request', async () => {
  const fetch = setup()
  await click('Try a scenario')
  change('Add security', 'VAS')
  change('VAS (%)', '20.01')
  expect(screen.getByText('Over target by 0.01%')).toBeTruthy()
  await click('Preview rebalance')
  expect((await screen.findByRole('alert')).textContent).toContain('cannot exceed 100%')
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('shows price coverage warnings instead of trade estimates', async () => {
  setup(true, {
    ...draft,
    plan: { ...draft.plan, revision: 1 },
    simulation: null,
    warnings: ['Refresh stale prices for BHP.'],
  })
  await screen.findByText('Refresh stale prices for BHP.')
  expect(screen.getByText('Rebalance preview unavailable')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Review holdings' }).getAttribute('href')).toBe(
    '/holdings',
  )
  expect(screen.queryByText('Projected cash')).toBeNull()
})

it('opens the currency from an allocation alert', async () => {
  const fetch = setup(
    false,
    { ...initial, plan: { ...initial.plan, currency: 'USD' } },
    '/allocation?currency=USD',
  )
  expect(await screen.findByRole('combobox', { name: 'Currency' })).toHaveProperty('value', 'USD')
  expect(fetch.mock.calls[0][0]).toMatch(/allocation\?currency=USD$/)
})
