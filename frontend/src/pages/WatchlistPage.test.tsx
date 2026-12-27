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

it('starts empty and adds a security without a target from its detail link', async () => {
  const { write, load } = show([], '/watchlist?ticker=BHP')
  const dialog = within(await screen.findByRole('dialog'))
  expect((dialog.getByLabelText('Security') as HTMLSelectElement).value).toBe('BHP')
  load.mockReturnValueOnce(Response.json([{ ...reached, target: null, status: 'watching' }]))
  fireEvent.click(dialog.getByRole('button', { name: 'Add security' }))
  expect(await screen.findByText('Watching')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Alert history (1 unread)' }).getAttribute('href')).toBe(
    ROUTES.priceAlerts,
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
  fireEvent.click(screen.getByRole('button', { name: 'Needs attention (1)' }))
  expect(await screen.findByText('Target paused')).toBeTruthy()
  expect(screen.getByText('Stale')).toBeTruthy()
  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: 'bhp' } })
  expect(screen.getByText('No securities match these filters.')).toBeTruthy()
  fireEvent.change(search, { target: { value: 'bank' } })
  expect(screen.getByText('Commonwealth Bank')).toBeTruthy()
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
