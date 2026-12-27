// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { WatchlistItem } from '../features/watchlist/api'
import WatchlistHighlights from '../features/watchlist/WatchlistHighlights'
import { AuthContext } from '../lib/auth'
import { ROUTES } from '../routes'
import WatchlistPage from './WatchlistPage'

const reached: WatchlistItem = {
  ticker: 'BHP',
  name: 'BHP Group',
  currency: 'AUD',
  close: '41.50',
  price_date: '2026-12-23',
  previous_price_date: '2026-12-22',
  day_change: '0.037500',
  price_status: 'current',
  target: { direction: 'at_or_above', price: '40.000000' },
  status: 'reached',
  move_to_target: null,
}
const pending: WatchlistItem = {
  ...reached,
  ticker: 'CBA',
  name: 'Commonwealth Bank',
  close: '100',
  day_change: '-0.010000',
  target: { direction: 'at_or_below', price: '90' },
  status: 'pending',
  move_to_target: '-0.1',
}
const risingTarget: WatchlistItem = {
  ...pending,
  ticker: 'WES',
  name: 'Wesfarmers',
  day_change: '0.000000',
  target: { direction: 'at_or_above', price: '102' },
  move_to_target: '0.02',
}
const missing: WatchlistItem = {
  ...reached,
  ticker: 'ANZ',
  name: 'ANZ Group',
  status: 'watching',
  price_status: 'missing',
  close: null,
  price_date: null,
  day_change: null,
  previous_price_date: null,
  target: null,
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function show(rows: WatchlistItem[], path: string = ROUTES.watchlist) {
  const write = vi.fn(
    async (_url: string, _options: RequestInit) => new Response(null, { status: 204 }),
  )
  const load = vi.fn(() => Response.json(rows))
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/securities')) return Response.json([reached, pending])
    if (url.includes('/watchlist/alerts?')) return Response.json({ unread: 1 })
    if (url.endsWith('/watchlist')) return load()
    return write(url, options)
  })
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext
        value={{
          state: { status: 'signedOut' },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <Routes>
          <Route path={ROUTES.watchlist} element={<WatchlistPage />} />
          <Route
            path={ROUTES.dashboard}
            element={<WatchlistHighlights state={{ status: 'loaded', data: rows }} />}
          />
        </Routes>
      </AuthContext>
    </MemoryRouter>,
  )
  return { write, load }
}

function tickers() {
  const results = screen.getByRole('table', { name: 'Watched securities' })
  return within(results)
    .getAllByRole('link')
    .map((link) => link.textContent)
}

function sortBy(name: string) {
  const option = screen.getByRole('option', { name }) as HTMLOptionElement
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: option.value } })
}

it('orders signed changes numerically and keeps unavailable comparisons last in both directions', async () => {
  show([reached, pending, risingTarget, missing])
  fireEvent.click(await screen.findByRole('button', { name: 'Table' }))
  const change = await screen.findByRole('columnheader', { name: 'Day change' })
  expect(tickers()).toEqual(['ANZ', 'BHP', 'CBA', 'WES'])
  expect(screen.getByText('+3.75%').title).toBe('22 Dec 2026 to 23 Dec 2026')
  expect(screen.getByText('-1.00%')).toBeTruthy()
  expect(screen.getByText('0.00%')).toBeTruthy()
  fireEvent.click(within(change).getByRole('button'))
  expect(change.getAttribute('aria-sort')).toBe('ascending')
  expect(tickers()).toEqual(['CBA', 'WES', 'BHP', 'ANZ'])
  sortBy('Biggest gain')
  expect(change.getAttribute('aria-sort')).toBe('descending')
  expect(tickers()).toEqual(['BHP', 'WES', 'CBA', 'ANZ'])
  sortBy('Ticker Z–A')
  expect(tickers()).toEqual(['WES', 'CBA', 'BHP', 'ANZ'])
})

it('ranks only pending targets by absolute distance and keeps the scale across filters and layouts', async () => {
  const { load } = show([reached, pending, risingTarget, missing])
  fireEvent.click(await screen.findByRole('button', { name: 'Table' }))
  sortBy('Nearest target')
  expect(tickers()).toEqual(['WES', 'CBA', 'BHP', 'ANZ'])
  sortBy('Furthest target')
  expect(tickers()).toEqual(['CBA', 'WES', 'BHP', 'ANZ'])
  fireEvent.click(screen.getByRole('button', { name: 'Pending targets 2' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cards' }))
  const cards = within(screen.getByRole('list', { name: 'Watched securities' }))
  expect(cards.getAllByRole('link').map((link) => link.textContent)).toEqual(['CBA', 'WES'])
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'wes' } })
  expect(
    cards.getByText('+2.0% to target').nextElementSibling?.firstElementChild?.getAttribute('style'),
  ).toContain('20%')
  expect(cards.queryByText('CBA')).toBeNull()
  expect(
    screen.getByRole('button', { name: 'Pending targets 2' }).getAttribute('aria-pressed'),
  ).toBe('true')
  fireEvent.click(cards.getByRole('button', { name: 'Edit target for WES' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  fireEvent.click(screen.getByRole('button', { name: 'Table' }))
  expect(tickers()).toEqual(['WES'])
  expect(
    screen.getByRole('columnheader', { name: 'Target distance' }).getAttribute('aria-sort'),
  ).toBe('descending')
  expect(load).toHaveBeenCalledTimes(1)
})

it('keeps split reviews and missing prices visible even without a target', async () => {
  show([{ ...reached, status: 'review' }, pending, missing])
  fireEvent.click(await screen.findByRole('button', { name: 'Table' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Needs attention 2' }))
  expect(tickers()).toEqual(['ANZ', 'BHP'])
  expect(screen.getByText('Review split')).toBeTruthy()
  expect(screen.getByText('Missing price')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'No target 1' }))
  expect(tickers()).toEqual(['ANZ'])
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'BHP' } })
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(tickers()).toEqual(['ANZ', 'BHP', 'CBA'])
})

it('starts empty and adds a security without a target from its detail link', async () => {
  const { write, load } = show([], '/watchlist?ticker=BHP')
  const dialog = within(await screen.findByRole('dialog'))
  expect((dialog.getByLabelText('Security') as HTMLSelectElement).value).toBe('BHP')
  load.mockReturnValueOnce(Response.json([{ ...reached, target: null, status: 'watching' }]))
  fireEvent.click(dialog.getByRole('button', { name: 'Add security' }))
  expect(await screen.findByText('Watching')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Alert history' }).getAttribute('href')).toBe(
    ROUTES.priceAlerts,
  )
  expect(screen.getByRole('link', { name: '1 unread' }).getAttribute('href')).toBe(
    ROUTES.priceAlerts + '?unread=1',
  )
  expect(write).toHaveBeenCalledWith(
    expect.stringMatching(/\/watchlist\/BHP$/),
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ target: null }),
    }),
  )
  expect(screen.getByRole('link', { name: 'BHP' }).getAttribute('href')).toBe('/securities/BHP')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('excludes watched securities, validates decimal prices and keeps a failed edit open', async () => {
  const { write, load } = show([reached])
  fireEvent.click(await screen.findByRole('button', { name: 'Add security' }))
  const dialog = within(await screen.findByRole('dialog'))
  expect(dialog.queryByRole('option', { name: /BHP/ })).toBeNull()
  fireEvent.change(dialog.getByLabelText('Security'), { target: { value: 'CBA' } })
  fireEvent.change(dialog.getByLabelText('Closing price'), { target: { value: 'at_or_below' } })
  const input = dialog.getByLabelText('Target price (AUD)') as HTMLInputElement
  const submit = dialog.getByRole('button', { name: 'Add security' })
  fireEvent.change(input, { target: { value: '0.0000001' } })
  fireEvent.click(submit)
  expect((await dialog.findByRole('alert')).textContent).toContain('positive price')
  expect(write).not.toHaveBeenCalled()
  write.mockResolvedValueOnce(Response.json({ detail: 'Try later.' }, { status: 503 }))
  fireEvent.change(input, { target: { value: '90.000000' } })
  fireEvent.click(submit)
  expect(await dialog.findByText('Try later.')).toBeTruthy()
  expect(input.value).toBe('90.000000')
  load.mockReturnValueOnce(Response.json([reached, pending]))
  fireEvent.click(submit)
  expect(await screen.findByText('-10.0% to target')).toBeTruthy()
  expect(JSON.parse(String(write.mock.calls[1][1].body))).toEqual({
    target: { direction: 'at_or_below', price: '90.000000' },
  })
})

it('shows target review after a split and lets the user clear the target without removing the security', async () => {
  const { write, load } = show([{ ...reached, status: 'review' }])
  fireEvent.click(await screen.findByRole('button', { name: 'Edit target for BHP' }))
  const dialog = within(await screen.findByRole('dialog'))
  expect(dialog.getByText(/split or consolidation/)).toBeTruthy()
  expect((dialog.getByLabelText('Target price (AUD)') as HTMLInputElement).value).toBe('40.000000')
  fireEvent.change(dialog.getByLabelText('Closing price'), { target: { value: '' } })
  load.mockReturnValueOnce(Response.json([{ ...reached, status: 'watching', target: null }]))
  fireEvent.click(dialog.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByText('Watching')).toBeTruthy()
  expect(JSON.parse(String(write.mock.calls[0][1].body))).toEqual({ target: null })
})

it('requires confirmation to remove a security and reloads the list', async () => {
  const { write, load } = show([reached])
  fireEvent.click(await screen.findByRole('button', { name: 'Remove BHP' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(write).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Remove BHP' }))
  load.mockReturnValueOnce(Response.json([]))
  fireEvent.click(screen.getByRole('button', { name: 'Remove security' }))
  expect(await screen.findByText(/Add a security to see/)).toBeTruthy()
  expect(write).toHaveBeenCalledWith(
    expect.stringMatching(/\/watchlist\/BHP$/),
    expect.objectContaining({ method: 'DELETE' }),
  )
})

it('links from dashboard to reached targets and filters stale prices by name', async () => {
  const stale = {
    ...pending,
    status: 'unavailable',
    price_status: 'stale',
    move_to_target: null,
  } as const
  show([reached, stale], ROUTES.dashboard)
  const link = await screen.findByRole('link', { name: 'View reached targets' })
  expect(screen.getByText('1 price target reached')).toBeTruthy()
  fireEvent.click(link)
  expect(await screen.findByText('BHP Group')).toBeTruthy()
  expect(screen.queryByText('Commonwealth Bank')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Needs attention 1' }))
  expect(await screen.findByText('Target paused')).toBeTruthy()
  expect(screen.getByText('Stale')).toBeTruthy()
  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: 'bhp' } })
  expect(screen.getByText('No securities match these filters.')).toBeTruthy()
  fireEvent.change(search, { target: { value: 'bank' } })
  expect(screen.getByText('Commonwealth Bank')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Edit target for CBA' }))
  const dialog = within(await screen.findByRole('dialog'))
  expect(dialog.getByText(/The last close is stale/)).toBeTruthy()
  fireEvent.click(dialog.getByRole('button', { name: 'Save changes' }))
  await screen.findByText('CBA updated.')
  expect((search as HTMLInputElement).value).toBe('bank')
  expect(
    screen.getByRole('button', { name: 'Needs attention 1' }).getAttribute('aria-pressed'),
  ).toBe('true')
})

it('recovers from a failed refresh without treating missing prices as reached', async () => {
  const { load } = show([reached])
  const refresh = await screen.findByRole('button', { name: 'Refresh' })
  load.mockReturnValueOnce(Response.json({ detail: 'Unavailable' }, { status: 503 }))
  fireEvent.click(refresh)
  expect(await screen.findByRole('alert')).toBeTruthy()
  load.mockReturnValueOnce(
    Response.json([
      { ...reached, status: 'unavailable', price_status: 'missing', close: null, price_date: null },
    ]),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.getByText('Missing price')).toBeTruthy())
  expect(screen.queryByText('Reached')).toBeNull()
})
