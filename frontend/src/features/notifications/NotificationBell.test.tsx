// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import NotificationBell from './NotificationBell'
import NotificationProvider from './NotificationProvider'
import type { NotificationPage } from './api'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function bell(account: string) {
  return (
    <MemoryRouter>
      <NotificationProvider key={account}>
        <NotificationBell />
      </NotificationProvider>
    </MemoryRouter>
  )
}

it('fetches details only when opened, reads nothing implicitly and clears the panel on account change', async () => {
  vi.stubGlobal('matchMedia', () => new EventTarget())
  let unread = 105
  const request = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method) throw new Error('Unexpected write')
    if (url.endsWith('/notifications/unread')) return Response.json({ unread })
    return Response.json({
      as_of: '2026-11-16T00:00:00Z',
      offset: 0,
      limit: 5,
      total: unread,
      unread,
      items: [
        {
          id: 'security:abc',
          occurred_at: '2026-11-15T00:00:00Z',
          is_read: false,
          event: {
            category: 'security',
            client_label: 'Browser',
            kind: 'sign_in_failed',
            method: 'password',
            new_browser: false,
            sessions_ended: 0,
          },
        },
      ],
    } satisfies NotificationPage)
  })
  vi.stubGlobal('fetch', request)
  const { rerender } = render(bell('first'))
  const toggle = await screen.findByRole('button', { name: 'Notifications, 105 unread' })
  expect(screen.getByText('99+').getAttribute('aria-hidden')).toBe('true')
  expect(request).toHaveBeenCalledTimes(1)
  expect(request.mock.calls[0][0]).toMatch(/\/notifications\/unread$/)
  fireEvent.click(toggle)
  expect((await screen.findByRole('link', { name: /Sign-in failed/ })).getAttribute('href')).toBe(
    '/account#security-activity',
  )
  expect(screen.getByRole('link', { name: 'View all notifications' }).getAttribute('href')).toBe(
    '/notifications',
  )
  expect(request.mock.calls.some(([url]) => url.includes('limit=5'))).toBe(true)
  fireEvent.pointerDown(document.body)
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(toggle)
  await screen.findByText('Sign-in failed')
  unread = 0
  rerender(bell('second'))
  expect(screen.queryByText('Sign-in failed')).toBeNull()
  expect(screen.queryByText('99+')).toBeNull()
  expect(await screen.findByRole('button', { name: 'Notifications, 0 unread' })).toBeTruthy()
  expect(request.mock.calls.every(([, init]) => !init.method)).toBe(true)
})

it('keeps the inbox reachable if the badge fails and retries when opened', async () => {
  vi.stubGlobal('matchMedia', () => new EventTarget())
  let failed = true
  const request = vi.fn(async (url: string) => {
    if (failed) return new Response(null, { status: 503 })
    return Response.json(url.endsWith('/notifications/unread') ? { unread: 0 } : { items: [] })
  })
  vi.stubGlobal('fetch', request)
  render(bell('first'))
  await waitFor(() => expect(request).toHaveBeenCalledOnce())
  fireEvent.click(screen.getByRole('button', { name: 'Notifications' }))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'View all notifications' })).toBeTruthy()
  failed = false
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No notifications yet.')).toBeTruthy()
})

it('skips background polling in hidden tabs and stops when signed out', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  const request = vi.fn(async () => Response.json({ unread: 1 }))
  vi.stubGlobal('fetch', request)
  const { unmount } = render(bell('first'))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000)
  })
  expect(request).toHaveBeenCalledTimes(1)
  hidden.mockReturnValue(false)
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(request).toHaveBeenCalledTimes(2)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000)
  })
  expect(request).toHaveBeenCalledTimes(3)
  unmount()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(request).toHaveBeenCalledTimes(3)
})

it('hides the badge when only muted notifications remain and requests just the bell preview', async () => {
  vi.stubGlobal('matchMedia', () => new EventTarget())
  const request = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method) throw new Error('Unexpected write')
    return Response.json(
      url.endsWith('/notifications/unread')
        ? { unread: 3, bell_unread: 0, muted_categories: ['health'] }
        : { items: [] },
    )
  })
  vi.stubGlobal('fetch', request)
  render(bell('first'))
  const toggle = await screen.findByRole('button', {
    name: 'Notifications, 0 unread in bell, 3 in inbox',
  })
  expect(toggle.textContent).toBe('')
  fireEvent.click(toggle)
  await screen.findByText('No recent notifications in the categories shown here.')
  expect(screen.getByText('1 category muted · 3 unread in inbox')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Preferences' }).getAttribute('href')).toBe(
    '/notifications/preferences',
  )
  expect(request.mock.calls.some(([url]) => url.includes('bell_only=true'))).toBe(true)
  expect(request.mock.calls.every(([, init]) => !init.method)).toBe(true)
})
