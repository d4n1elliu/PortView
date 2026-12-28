// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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

const rounded = {
  ...draft,
  simulation: {
    ...draft.simulation!,
    trades: [
      draft.simulation!.trades[0],
      {
        ...draft.simulation!.trades[1],
        price: '59',
        units: '5',
        amount: '295',
        projected_value: '295',
        projected_pct: '29.50',
      },
    ],
    projected_cash: '105',
    purchases: '295',
    projected_cash_pct: '10.50',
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
async function previewTargets() {
  await click('Preview targets')
  change('BHP (%)', '60')
  change('Add security', 'VAS')
  change('VAS (%)', '30')
  expect(screen.getByText('Cash target 10%')).toBeTruthy()
  await click('Preview rebalance')
  await screen.findByText('Unsaved preview')
}

it('compares target and projected weights without changing the current balance or saving', async () => {
  const fetch = setup(false)
  fetch.mockResolvedValueOnce(Response.json(rounded))
  const overview = within(await screen.findByRole('region', { name: 'AUD allocation summary' }))
  expect(overview.queryByRole('button', { name: 'Projected' })).toBeNull()
  await previewTargets()
  const mix = within(overview.getByRole('group', { name: 'Portfolio mix' }))
  fireEvent.click(mix.getByRole('button', { name: 'Target' }))
  const target = overview.getByRole('button', { name: /VAS/ })
  expect(target.textContent).toContain('30%')
  fireEvent.click(target)
  fireEvent.click(mix.getByRole('button', { name: 'Projected' }))
  expect(overview.getByRole('button', { name: /VAS/ }).getAttribute('aria-pressed')).toBe('true')
  expect(overview.getByRole('button', { name: /VAS/ }).textContent).toContain('29.5%')
  expect(overview.getByRole('button', { name: /Cash/ }).textContent).toContain('10.5%')
  expect(overview.getByText('$200.00')).toBeTruthy()
  await click('Discard preview')
  expect(overview.queryByRole('group', { name: 'Projected weights' })).toBeNull()
  expect(overview.getByRole('group', { name: 'Current weights' }).textContent).toContain('80%')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('groups small positions together and keeps cash separate in the mix', async () => {
  setup(true, {
    ...initial,
    rows: [
      ...[30, 20, 15, 8, 7].map((weight, index) => ({
        ...initial.rows[0],
        ticker: 'ABC' + index,
        weight_pct: String(weight),
        value: String(weight * 10),
      })),
      initial.rows[1],
    ],
  })
  const mix = within(await screen.findByRole('group', { name: 'Current weights' }))
  expect(mix.getAllByRole('button')).toHaveLength(5)
  expect(mix.getByRole('button', { name: /Other \(2\)/ }).textContent).toContain('15%')
  expect(mix.getByRole('button', { name: /Cash/ }).textContent).toContain('20%')
  expect(screen.getByRole('link', { name: 'ABC4' })).toBeTruthy()
})

it('withholds the current mix when a holding is unpriced and keeps known cash visible', async () => {
  setup(true, {
    ...initial,
    total_value: null,
    rows: [
      {
        ...initial.rows[0],
        price_status: 'missing',
        price: null,
        value: null,
        weight_pct: null,
        concentrated: false,
      },
      { ...initial.rows[1], weight_pct: null },
    ],
    warnings: ['Refresh missing prices for BHP.'],
  })
  const overview = within(await screen.findByRole('region', { name: 'AUD allocation summary' }))
  expect(overview.queryByRole('group', { name: 'Current weights' })).toBeNull()
  expect(overview.getByText(/Current weights need/)).toBeTruthy()
  expect(overview.getByText('$200.00')).toBeTruthy()
  expect(screen.getByText('Missing price')).toBeTruthy()
})

it('keeps search, filters and numeric ordering across layouts without filtering the plan', async () => {
  const fetch = setup(false, { ...rounded, plan: { ...rounded.plan, revision: 1 } })
  await click('Table')
  const table = within(screen.getByRole('table', { name: 'Portfolio weights' }))
  expect(table.getAllByRole('img', { name: 'Drift alert' })).toHaveLength(3)
  fireEvent.click(table.getByRole('button', { name: 'Drift' }))
  expect(table.getAllByRole('row')[1].textContent).toContain('VAS')
  expect(table.getAllByRole('row')[2].textContent).toContain('Cash')
  expect(table.getAllByRole('row')[3].textContent).toContain('BHP')
  fireEvent.click(screen.getByRole('button', { name: /Underweight/ }))
  expect(table.getAllByRole('row')).toHaveLength(2)
  expect(table.getByText('29.5%')).toBeTruthy()
  expect(screen.getByRole('list', { name: 'Simulated trades' }).children).toHaveLength(2)
  change('Search positions', 'DiverSified')
  await click('Cards')
  const cards = within(screen.getByRole('list', { name: 'Portfolio weights' }))
  expect(cards.getByRole('link').textContent).toBe('VAS')
  expect(cards.getByText('-30.0 pp')).toBeTruthy()
  expect(screen.getByLabelText('Sort by')).toHaveProperty('value', 'drift')
  await click('Sort descending')
  await click('Price scenarios')
  await click('Weights & trades')
  expect(screen.getByLabelText('Search positions')).toHaveProperty('value', 'DiverSified')
  change('Search positions', 'bhp')
  expect(screen.queryByRole('list', { name: 'Portfolio weights' })).toBeNull()
  await click('Clear filters')
  await click('Table')
  const restored = within(screen.getByRole('table', { name: 'Portfolio weights' }))
  expect(restored.getByRole('columnheader', { name: 'Drift' }).getAttribute('aria-sort')).toBe(
    'descending',
  )
  expect(restored.getAllByRole('row')[1].textContent).toContain('BHP')
  fireEvent.click(screen.getByRole('button', { name: /Concentration/ }))
  expect(restored.getByRole('link').textContent).toBe('BHP')
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('keeps unpriced rows last in both directions and exposes price issues without targets', async () => {
  setup(false, {
    ...initial,
    total_value: null,
    rows: [
      { ...initial.rows[0], price_status: 'stale', concentrated: false, weight_pct: null },
      {
        ...initial.rows[0],
        ticker: 'VAS',
        price_status: 'missing',
        value: null,
        weight_pct: null,
        concentrated: false,
      },
      { ...initial.rows[1], weight_pct: null },
    ],
    warnings: ['Refresh missing prices for VAS.'],
  })
  await click('Table')
  const table = within(screen.getByRole('table', { name: 'Portfolio weights' }))
  expect(table.queryByText('Target')).toBeNull()
  expect(table.queryByText('Projected')).toBeNull()
  expect(screen.queryByRole('button', { name: /Drift alerts/ })).toBeNull()
  for (const first of ['Cash', 'BHP']) {
    fireEvent.click(table.getByRole('button', { name: 'Value' }))
    expect(table.getAllByRole('row')[1].textContent).toContain(first)
    expect(table.getAllByRole('row').at(-1)?.textContent).toContain('VAS')
  }
  fireEvent.click(screen.getByRole('button', { name: /Price issues/ }))
  expect(table.queryByText('Cash')).toBeNull()
  expect(table.getByText(/Stale/)).toBeTruthy()
  expect(table.getByText('Missing price')).toBeTruthy()
})

it('keeps unchanged weights for a simulation without trades and shows any cash shortfall', async () => {
  const data = {
    ...draft,
    plan: { ...draft.plan, revision: 1 },
    simulation: {
      ...draft.simulation!,
      trades: [],
      purchases: '0',
      sales: '0',
      projected_cash: '200',
      projected_cash_pct: '20',
      cash_reserve: '205',
    },
  }
  setup(true, data)
  const preview = within(await screen.findByRole('region', { name: 'Rebalance preview' }))
  expect(preview.getByText(/No trades fit/)).toBeTruthy()
  expect(preview.getByText(/below the target/)).toBeTruthy()
  const mix = within(screen.getByRole('group', { name: 'Portfolio mix' }))
  fireEvent.click(mix.getByRole('button', { name: 'Projected' }))
  const projected = within(screen.getByRole('group', { name: 'Projected weights' }))
  expect(projected.getByRole('button', { name: /BHP/ }).textContent).toContain('80%')
  expect(projected.getByRole('button', { name: /Cash/ }).textContent).toContain('20%')
})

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
  await previewTargets()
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
  await previewTargets()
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
  await previewTargets()
  await click('Save targets')
  expect((await screen.findByRole('alert')).textContent).toContain('Targets changed.')
  expect(screen.getByText('Unsaved preview')).toBeTruthy()
  await click('Discard and reload')
  await screen.findByText('Preview targets')
  expect(screen.queryByText('Unsaved preview')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(4)
})

it('rejects weights over 100% without a network request', async () => {
  const fetch = setup()
  await click('Preview targets')
  change('Add security', 'VAS')
  change('VAS (%)', '20.01')
  expect(screen.getByText('Over target by 0.01%')).toBeTruthy()
  await click('Preview rebalance')
  expect((await screen.findByRole('alert')).textContent).toContain('cannot exceed 100%')
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('lets users remove draft additions and restore current weights without changing limits', async () => {
  const fetch = setup()
  await click('Preview targets')
  change('Drift alert (pp)', '2.5')
  change('Concentration limit (%)', '40')
  change('BHP (%)', '50.25')
  change('Add security', 'VAS')
  change('VAS (%)', '49.75')
  expect(screen.getByText('Cash target 0%')).toBeTruthy()
  change('VAS (%)', '49.751')
  expect(screen.getByRole('button', { name: 'Preview rebalance' })).toHaveProperty('disabled', true)
  expect(screen.queryByText('Cash target 0%')).toBeNull()
  await click('Remove VAS')
  expect(document.activeElement).toBe(screen.getByLabelText('Add security'))
  expect(screen.getByText('Cash target 49.75%')).toBeTruthy()
  expect(screen.getByRole('option', { name: 'VAS' })).toBeTruthy()
  await click('Use current weights')
  expect(screen.getByLabelText('BHP (%)')).toHaveProperty('value', '80.00')
  expect(screen.getByText('Cash target 20%')).toBeTruthy()
  expect(screen.getByLabelText('Drift alert (pp)')).toHaveProperty('value', '2.5')
  expect(screen.getByLabelText('Concentration limit (%)')).toHaveProperty('value', '40')
  await click('Cancel')
  expect(screen.queryByText('Unsaved preview')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('lets users drop an unheld target after preview without removing a current holding', async () => {
  const fetch = setup()
  fetch.mockResolvedValueOnce(Response.json(draft))
  await previewTargets()
  await click('Edit targets')
  expect(screen.queryByRole('button', { name: 'Remove BHP' })).toBeNull()
  await click('Remove VAS')
  expect(screen.getByText('Cash target 40%')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByLabelText('Add security'))
  await click('Cancel')
  expect(screen.getByText('Unsaved preview')).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(2)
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

function results() {
  return within(screen.getByLabelText('Scenario results'))
}

function addMove(name: string, value: string) {
  const option = screen.getByRole('option', { name }) as HTMLOptionElement
  change('Add a sector or holding', option.value)
  change(name + ' (%)', value)
}

it('compares the same price changes before and after an analyst previews targets', async () => {
  const fetch = setup(false)
  fetch.mockResolvedValueOnce(Response.json(draft))
  await click('Price scenarios')
  expect(results().getByText('$920.00')).toBeTruthy()
  expect(results().queryByText('After rebalance')).toBeNull()
  await click('-20%')
  expect(results().getByText('$840.00')).toBeTruthy()
  await previewTargets()
  expect(results().getByText('$840.00')).toBeTruthy()
  expect(results().getByText('$820.00')).toBeTruthy()
  expect(results().getByText('-$20.00')).toBeTruthy()
  expect(results().getByText('-2.0 pp')).toBeTruthy()
  addMove('Sector · Materials', '5')
  expect(results().getByText('$1,040.00')).toBeTruthy()
  expect(results().getByText('$970.00')).toBeTruthy()
  addMove('Holding · BHP', '0')
  expect(results().getByText('$1,000.00')).toBeTruthy()
  expect(results().getByText('$940.00')).toBeTruthy()
  expect(screen.queryByRole('option', { name: 'Holding · BHP' })).toBeNull()
  await click('Remove Holding BHP')
  expect(results().getByText('$970.00')).toBeTruthy()
  await click('Weights & trades')
  expect(screen.getByText('Rebalance preview')).toBeTruthy()
  await click('Price scenarios')
  expect(results().getByText('$970.00')).toBeTruthy()
  await click('Discard preview')
  expect(results().getByText('$1,040.00')).toBeTruthy()
  expect(results().queryByText('After rebalance')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Save targets' })).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(JSON.parse(String(fetch.mock.calls[1][1]?.body))).toEqual(draft.plan)
})

it('uses whole-unit trade values and keeps price changes out of saved targets', async () => {
  const fetch = setup()
  fetch
    .mockResolvedValueOnce(Response.json(rounded))
    .mockResolvedValueOnce(
      Response.json({ ...rounded, plan: { ...rounded.plan, revision: 1 } }, { status: 201 }),
    )
  await previewTargets()
  await click('Price scenarios')
  change('Market change (%)', '-100')
  expect(results().getByText('$200.00')).toBeTruthy()
  expect(results().getByText('$105.00')).toBeTruthy()
  addMove('Holding · VAS', '10')
  expect(results().getByText('$429.50')).toBeTruthy()
  await click('Save targets')
  await screen.findByRole('button', { name: 'Refresh' })
  expect(JSON.parse(String(fetch.mock.calls[2][1]?.body))).toEqual(draft.plan)
  expect(results().getByText('$429.50')).toBeTruthy()
})

it('hides invalid estimates and resets custom changes locally', async () => {
  const fetch = setup()
  await click('Price scenarios')
  addMove('Holding · BHP', '-105')
  expect(screen.getByRole('alert').textContent).toContain('two decimal places')
  expect(screen.queryByLabelText('Scenario results')).toBeNull()
  await click('Reset scenario')
  expect(screen.queryByLabelText('Holding · BHP (%)')).toBeNull()
  expect(results().getByText('$1,000.00')).toBeTruthy()
  change('Market change (%)', '')
  expect(screen.queryByLabelText('Scenario results')).toBeNull()
  await click('+10%')
  expect(results().getByText('$1,080.00')).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('pauses price scenarios for incomplete or stale allocations', async () => {
  setup(false, { ...initial, warnings: ['Refresh stale prices for BHP.'] })
  await click('Price scenarios')
  expect(screen.getByText('Refresh stale prices for BHP.')).toBeTruthy()
  expect(screen.queryByLabelText('Scenario results')).toBeNull()
  expect(screen.queryByLabelText('Market change (%)')).toBeNull()
})

it('withholds all projections when holdings and cash do not match the starting value', async () => {
  setup(false, { ...draft, simulation: { ...draft.simulation!, projected_cash: '99.99' } })
  expect(await screen.findByText(/projected balance could not be verified/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Projected' })).toBeNull()
  expect(screen.queryByRole('columnheader', { name: 'Projected' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Rebalance preview' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Target' })).toBeTruthy()
  await click('Price scenarios')
  expect(screen.getByText(/complete allocation/)).toBeTruthy()
  expect(screen.queryByLabelText('Scenario results')).toBeNull()
})

it('clears assumptions on currency changes and explains cash-only balances', async () => {
  const fetch = setup()
  fetch.mockResolvedValueOnce(
    Response.json({
      ...initial,
      plan: { ...initial.plan, currency: 'USD' },
      rows: [initial.rows[1]],
      total_value: '200.00',
    }),
  )
  await click('Price scenarios')
  addMove('Holding · BHP', '-50')
  change('Currency', 'USD')
  await click('Price scenarios')
  expect(screen.getByText(/holds only cash/)).toBeTruthy()
  expect(screen.queryByLabelText('Holding · BHP (%)')).toBeNull()
  expect(screen.queryByLabelText('Scenario results')).toBeNull()
})
