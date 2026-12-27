// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { PriceAlert } from '../features/watchlist/api'
import { AuthContext } from '../lib/auth'
import { ROUTES } from '../routes'
import PriceAlertsPage from './PriceAlertsPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function item(id: number, overrides: Partial<PriceAlert> = {}): PriceAlert {
  return {
    id,
    ticker: 'BHP',
    currency: 'AUD',
    price_date: '2026-12-17',
    close: '40.125',
    target: { direction: 'at_or_above', price: '40' },
    is_read: false,
    ...overrides,
  }
}

function show(rows: PriceAlert[], unread = false) {
  const write = vi.fn(async (ids: number[]) => {
    for (const row of rows) if (ids.includes(row.id)) row.is_read = true
    return new Response(null, { status: 204 })
  })
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith('/watchlist/alerts/read') && options.method === 'POST') {
      return write(JSON.parse(String(options.body)).ids)
    }
    const params = new URL(url, 'http://localhost').searchParams
    const unseen = rows.filter((row) => !row.is_read)
    const visible = params.get('unread_only') === 'true' ? unseen : rows
    const offset = Number(params.get('offset'))
    const limit = Number(params.get('limit'))
    return Response.json({
      items: visible.slice(offset, offset + limit),
      total: visible.length,
      unread: unseen.length,
      limit,
      offset,
    })
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={[ROUTES.priceAlerts + (unread ? '?unread=1' : '')]}>
      <AuthContext
        value={{
          state: { status: 'signedOut' },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <PriceAlertsPage />
      </AuthContext>
    </MemoryRouter>,
  )
  return { write, fetch }
}

it('shows original prices and directions and switches between all and unread alerts', async () => {
  const { write } = show(
    [
      item(4),
      item(3, { ticker: 'CBA', is_read: true, target: { direction: 'at_or_below', price: '50' } }),
    ],
    true,
  )
  expect((await screen.findByRole('link', { name: 'BHP' })).getAttribute('href')).toBe(
    '/securities/BHP',
  )
  expect(screen.queryByText('CBA')).toBeNull()
  expect(screen.getByText('$40.125')).toBeTruthy()
  expect(screen.getByText('At or above')).toBeTruthy()
  expect(write).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /Mark as read for BHP/ }))
  expect(await screen.findByText('No unread price alerts.')).toBeTruthy()
  expect(write).toHaveBeenCalledWith([4])
  fireEvent.click(screen.getByRole('button', { name: 'All alerts' }))
  expect(await screen.findByText('At or below')).toBeTruthy()
  expect(screen.getAllByText('Read')).toHaveLength(2)
})

it('limits bulk acknowledgment to visible unread alerts, even when a new alert arrives', async () => {
  const rows = Array.from({ length: 11 }, (_, i) => item(i + 1, { is_read: i === 0 }))
  const { write } = show(rows)
  const button = await screen.findByRole('button', { name: 'Mark page as read' })
  rows.unshift(item(12))
  fireEvent.click(button)
  expect(await screen.findByRole('button', { name: 'Unread (2)' })).toBeTruthy()
  expect(write).toHaveBeenCalledWith([2, 3, 4, 5, 6, 7, 8, 9, 10])
})

it('returns to the previous page when the last unread item is cleared', async () => {
  const rows = Array.from({ length: 10 }, (_, i) => item(i + 1))
  show([...rows, item(11, { ticker: 'CBA' })], true)
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
  fireEvent.click(await screen.findByRole('button', { name: /Mark as read for CBA/ }))
  expect(await screen.findByRole('button', { name: 'Unread (10)' })).toBeTruthy()
  expect(screen.queryByText('CBA')).toBeNull()
  expect(screen.getAllByRole('link', { name: 'BHP' })).toHaveLength(10)
})

it('preserves unread alerts on a failed save and supports retry', async () => {
  const { write } = show([item(1)])
  write.mockResolvedValueOnce(Response.json({ detail: 'Could not save.' }, { status: 503 }))
  fireEvent.click(await screen.findByRole('button', { name: /Mark as read for BHP/ }))
  expect((await screen.findByRole('alert')).textContent).toBe('Could not save.')
  expect(screen.getByText('Unread (1)')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Mark as read for BHP/ }))
  expect(await screen.findByText('Read')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('recovers from a failed refresh and explains an empty history', async () => {
  const { fetch } = show([])
  await screen.findByText('No price alerts yet.')
  fetch.mockResolvedValueOnce(Response.json({ detail: 'Offline' }, { status: 503 }))
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.getByText('No price alerts yet.')).toBeTruthy())
  expect(screen.getByRole('link', { name: 'Back to watchlist' }).getAttribute('href')).toBe(
    '/watchlist',
  )
  expect(screen.getByRole('link', { name: 'Email preferences' }).getAttribute('href')).toBe(
    '/account#price-alert-emails',
  )
})
