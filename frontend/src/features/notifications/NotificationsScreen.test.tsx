// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import NotificationsScreen from './NotificationsScreen'
import type { NotificationItem, NotificationPage } from './api'
import { NotificationContext } from './useNotifications'

const through = '2026-12-27T07:45:00Z'
const price: NotificationItem = {
  id: 'watchlist:7',
  occurred_at: null,
  is_read: false,
  event: {
    category: 'watchlist',
    ticker: 'BHP',
    price_date: '2026-12-23',
    currency: 'AUD',
    direction: 'at_or_below',
    close: '35.123456',
    target_price: '36',
  },
}
const report: NotificationItem = {
  id: 'reports:monthly:2026-11-30',
  occurred_at: '2026-12-01T01:00:00Z',
  is_read: false,
  event: {
    category: 'reports',
    frequency: 'monthly',
    date_from: '2026-11-01',
    date_to: '2026-11-30',
    status: 'failed',
  },
}

function page(items: NotificationItem[], overrides: Partial<NotificationPage> = {}) {
  return Response.json({
    items,
    offset: 0,
    limit: 10,
    total: items.length,
    unread: items.filter((item) => !item.is_read).length,
    as_of: through,
    ...overrides,
  } satisfies NotificationPage)
}

function show(...responses: Response[]) {
  const request = vi.fn(async (_url: string, _init: RequestInit) => {
    const next = responses.shift()
    if (!next) throw new Error('Unexpected request')
    return next
  })
  const refresh = vi.fn()
  vi.stubGlobal('fetch', request)
  render(
    <MemoryRouter>
      <NotificationContext
        value={{ counts: { unread: 1, bell_unread: 1, muted_categories: [] }, refresh }}
      >
        <NotificationsScreen />
      </NotificationContext>
    </MemoryRouter>,
  )
  return { request, refresh }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows legacy price dates and precise prices, and links to the appropriate source', async () => {
  const health: NotificationItem = {
    id: 'health:4',
    occurred_at: through,
    is_read: true,
    event: {
      category: 'health',
      awaiting_data: false,
      resolved_on: null,
      details: {
        kind: 'drawdown',
        as_of: '2026-12-26',
        peak_date: '2026-12-01',
        limit_pct: '10',
        decline_pct: '12',
      },
    },
  }
  const { request } = show(page([health, price, report]))
  expect((await screen.findByRole('link', { name: 'View drawdown' })).getAttribute('href')).toBe(
    '/dashboard#drawdown',
  )
  expect(screen.getByText('23 Dec 2026').getAttribute('datetime')).toBe('2026-12-23')
  expect(
    screen.getByText(/closed at \$35\.123456 AUD, at or below your \$36\.00 target/),
  ).toBeTruthy()
  expect(screen.getByRole('link', { name: 'View BHP' }).getAttribute('href')).toBe(
    '/securities/BHP',
  )
  expect(screen.getByRole('link', { name: 'Review delivery history' }).getAttribute('href')).toBe(
    '/reports?view=history',
  )
  expect(request).toHaveBeenCalledTimes(1)
})

it('only refreshes the badge on a successful write and lets a failed update be retried', async () => {
  const { request, refresh } = show(
    page([report]),
    Response.json({ detail: 'Please try again.' }, { status: 409 }),
    new Response(null, { status: 204 }),
    page([{ ...report, is_read: true }]),
    new Response(null, { status: 204 }),
    page([report]),
  )
  const button = await screen.findByRole('button', { name: /^Mark as read for Monthly/ })
  fireEvent.click(button)
  expect((await screen.findByRole('alert')).textContent).toBe('Please try again.')
  expect(refresh).not.toHaveBeenCalled()
  expect(request.mock.calls[1][0]).toMatch(/\/notifications\/reports%3Amonthly%3A2026-11-30$/)
  expect(request.mock.calls[1][1]).toMatchObject({
    method: 'PATCH',
    body: JSON.stringify({ is_read: true }),
  })
  fireEvent.click(button)
  fireEvent.click(await screen.findByRole('button', { name: /^Mark as unread for Monthly/ }))
  expect(await screen.findByRole('button', { name: /^Mark as read for Monthly/ })).toBeTruthy()
  expect(request.mock.calls[4][1]).toMatchObject({
    method: 'PATCH',
    body: JSON.stringify({ is_read: false }),
  })
  expect(refresh).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alert')).toBeNull()
})

it('marks every page in the selected category through the server timestamp and resets pagination', async () => {
  const { request } = show(
    page([price, report]),
    page([report], { total: 11, unread: 11 }),
    page([report], { total: 11, unread: 11 }),
    page([report], { total: 11, unread: 11, offset: 10, as_of: '2026-12-27T08:00:00Z' }),
    new Response(null, { status: 204 }),
    page([]),
  )
  await screen.findByText('BHP reached your price target')
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'reports' } })
  await screen.findByText(/1–1 of 11/)
  fireEvent.click(screen.getByLabelText('Unread only'))
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
  await screen.findByText(/11–11 of 11/)
  const params = new URL(request.mock.calls[3][0], 'http://localhost').searchParams
  expect(Object.fromEntries(params)).toEqual({
    category: 'reports',
    unread_only: 'true',
    offset: '10',
    limit: '10',
  })
  fireEvent.click(screen.getByRole('button', { name: /Mark all .*reports/i }))
  expect(await screen.findByText('No unread notifications.')).toBeTruthy()
  expect(request.mock.calls[4][0]).toMatch(/\/notifications\/read-all$/)
  expect(request.mock.calls[4][1].method).toBe('POST')
  expect(JSON.parse(String(request.mock.calls[4][1].body))).toEqual({
    category: 'reports',
    through: '2026-12-27T08:00:00Z',
  })
  expect(request.mock.calls[5][0]).toContain('offset=0')
  expect(screen.getByRole('button', { name: /Mark all .*reports/i })).toHaveProperty(
    'disabled',
    true,
  )
})

it('returns to the previous page after reading the last item on an unread page', async () => {
  const first = Array.from({ length: 10 }, (_, i) => ({ ...report, id: 'reports:weekly:' + i }))
  const { request } = show(
    page(first, { total: 11, unread: 11 }),
    page(first, { total: 11, unread: 11 }),
    page([price], { total: 11, unread: 11, offset: 10 }),
    new Response(null, { status: 204 }),
    page(first),
  )
  await screen.findByText(/1–10 of 11/)
  fireEvent.click(screen.getByLabelText('Unread only'))
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
  fireEvent.click(await screen.findByRole('button', { name: /Mark as read for BHP/ }))
  await screen.findByText(/10 notifications/)
  expect(request.mock.calls[4][0]).toContain('offset=0')
  expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('status'))
})

it('recovers from a failed load and refreshes when the tab regains focus', async () => {
  const { request } = show(new Response(null, { status: 500 }), page([]), page([price]))
  expect(await screen.findByRole('alert')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No notifications yet.')).toBeTruthy()
  fireEvent.focus(window)
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3))
  expect(await screen.findByText('BHP reached your price target')).toBeTruthy()
})

it('keeps the complete inbox available when categories are muted in the bell', async () => {
  const request = vi.fn(async (_url: string) => page([price, report]))
  vi.stubGlobal('fetch', request)
  render(
    <MemoryRouter>
      <NotificationContext
        value={{
          counts: { unread: 2, bell_unread: 0, muted_categories: ['watchlist', 'reports'] },
          refresh: vi.fn(),
        }}
      >
        <NotificationsScreen />
      </NotificationContext>
    </MemoryRouter>,
  )
  await screen.findByRole('list', { name: 'Notification history' })
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  expect(screen.getByText(/The bell skips Watchlist and Reports/)).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Notification preferences' }).getAttribute('href')).toBe(
    '/notifications/preferences',
  )
  expect(request.mock.calls[0][0]).not.toContain('bell_only')
})
