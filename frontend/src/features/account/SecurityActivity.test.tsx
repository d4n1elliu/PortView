// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { formatDateTime } from '../../lib/format'
import SecurityActivity from './SecurityActivity'
import type { SecurityActivityPage, SecurityEvent } from './api'

function event(kind: SecurityEvent['kind'], overrides: Partial<SecurityEvent> = {}): SecurityEvent {
  return {
    id: crypto.randomUUID(),
    created_at: '2026-12-26T22:46:00Z',
    kind,
    client_label: 'Firefox on Windows',
    method: null,
    new_browser: false,
    sessions_ended: 0,
    ...overrides,
  }
}

function history(items: SecurityEvent[], overrides: Partial<SecurityActivityPage> = {}) {
  return Response.json({
    available: true,
    limit: 5,
    offset: 0,
    total: items.length,
    items,
    ...overrides,
  } satisfies SecurityActivityPage)
}

function show(...responses: Response[]) {
  const fetch = vi.fn(async (_url: string) => responses.shift()!)
  vi.stubGlobal('fetch', fetch)
  render(<SecurityActivity />)
  return fetch
}

function select(value: string) {
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter security activity' }), {
    target: { value },
  })
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows local times, verification methods, unfamiliar browsers and session counts', async () => {
  const login = event('signed_in', { method: 'passkey', new_browser: true })
  show(
    history([
      login,
      event('sign_in_failed', { method: 'recovery_code' }),
      event('password_changed', { sessions_ended: 1 }),
      event('sessions_revoked', { sessions_ended: 3 }),
      event('signed_out'),
    ]),
  )
  const list = await screen.findByRole('list', { name: 'Security events' })
  const rows = within(list).getAllByRole('listitem')
  expect(rows).toHaveLength(5)
  expect(within(rows[0]).getByText('Signed in')).toBeTruthy()
  expect(within(rows[0]).getByText('Firefox on Windows · Passkey')).toBeTruthy()
  expect(within(rows[0]).getByText(formatDateTime(login.created_at)).getAttribute('datetime')).toBe(
    login.created_at,
  )
  expect(screen.getAllByText('New browser')).toHaveLength(1)
  expect(rows[1].textContent).toContain('Sign-in failed')
  expect(rows[1].textContent).toContain('Recovery code')
  expect(rows[2].textContent).toContain('1 session ended')
  expect(rows[3].textContent).toContain('Signed out of 3 other sessions')
  expect(rows[3].textContent).toContain('Requested from Firefox on Windows')
  expect(rows[4].textContent).toContain('Signed out')
  expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
})

it('pages backwards through time, resets the page on filter changes and refreshes the filter', async () => {
  const items = [
    'passkey_added',
    'passkey_removed',
    'recovery_codes_replaced',
    'two_factor_disabled',
    'password_reset',
  ] as const
  const first = items.map((kind) => event(kind))
  const fetch = show(
    history(first, { total: 6 }),
    history([event('signed_out')], { total: 6, offset: 5 }),
    history([]),
    history([event('sign_in_failed', { method: 'password' })]),
    history([]),
  )
  expect(await screen.findByText('1–5 of 6 events')).toBeTruthy()
  expect(screen.getByText('Passkey added')).toBeTruthy()
  expect(screen.getByText('Passkey removed')).toBeTruthy()
  expect(screen.getByText('Recovery codes replaced')).toBeTruthy()
  expect(screen.getByText('Two-factor authentication turned off')).toBeTruthy()
  expect(screen.getByText('Password reset')).toBeTruthy()
  expect(screen.queryByText('New browser')).toBeNull()
  click('Next')
  expect(await screen.findByText('Event 6 of 6')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('combobox'))
  select('failed_sign_ins')
  expect(await screen.findByText('No activity matches this filter.')).toBeTruthy()
  click('Refresh security activity')
  expect(await screen.findByText('Sign-in failed')).toBeTruthy()
  select('')
  expect(await screen.findByText('No security activity yet.')).toBeTruthy()
  expect(fetch.mock.calls.map(([url]) => url.split('/auth/security-activity?')[1])).toEqual([
    'limit=5&offset=0',
    'limit=5&offset=5',
    'limit=5&offset=0&category=failed_sign_ins',
    'limit=5&offset=0&category=failed_sign_ins',
    'limit=5&offset=0',
  ])
})

it('recovers when the oldest page expires and retries a failed load', async () => {
  const rows = Array.from({ length: 5 }, () => event('signed_out'))
  show(
    history(rows, { total: 6 }),
    history([], { total: 5, offset: 5 }),
    Response.json({ detail: 'Try later' }, { status: 503 }),
    history(rows),
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Return to first page' }))
  expect((await screen.findByRole('alert')).textContent).toBe('Try later')
  click('Try again')
  expect(await screen.findByRole('list', { name: 'Security events' })).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})
