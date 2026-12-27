// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

import AccountSecurity from './AccountSecurity'
import type { SessionOverview } from './api'

const current = {
  client_label: 'Safari on macOS',
  created_at: '2026-12-27T02:15:00Z',
  expires_at: '2026-12-27T10:15:00Z',
}
const phone = { ...current, client_label: 'Chrome on Android', reference: crypto.randomUUID() }
const tablet = { ...current, client_label: 'Safari on iPadOS', reference: crypto.randomUUID() }
const alone = { current, others: [], can_manage: true }

beforeAll(() => {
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

function show(overview: SessionOverview, history = () => Response.json({ available: false })) {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(overview))
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (url.includes('/auth/security-activity?')) return Promise.resolve(history())
    if (url.endsWith('/auth/passkeys')) {
      return Promise.resolve(
        Response.json({ can_manage: false, passkeys: [], recovery_codes_remaining: 0 }),
      )
    }
    return fetch(url, init)
  })
  render(<AccountSecurity />)
  return fetch
}

function confirm(name = 'Sign out') {
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }))
}

it('marks the current session and limits locked accounts to this browser', async () => {
  show({ ...alone, can_manage: false })
  const list = await screen.findByRole('list', { name: 'Active sessions' })
  expect(within(list).getByText('This session')).toBeTruthy()
  expect(within(list).getByText(current.client_label)).toBeTruthy()
  expect([...list.querySelectorAll('time')].map((time) => time.dateTime)).toEqual([
    current.created_at,
    current.expires_at,
  ])
  expect(screen.getByText(/only view the current session/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Sign out/ })).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Security activity' })).toBeNull()
})

it('lets the user cancel, retry a failed sign-out and refresh only after confirmation', async () => {
  const history = vi.fn(() => Response.json({ available: true, items: [], total: 0 }))
  const fetch = show({ ...alone, others: [phone, tablet] }, history)
    .mockResolvedValueOnce(Response.json({ detail: 'Try later' }, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ ...alone, others: [tablet] }))

  const button = await screen.findByRole('button', { name: /^Sign out of Chrome/ })
  fireEvent.click(button)
  expect(screen.getByRole('dialog').textContent).toContain('You’ll stay signed in here.')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(fetch).toHaveBeenCalledTimes(1)
  fireEvent.click(button)
  confirm()
  expect((await screen.findByRole('alert')).textContent).toBe('Try later')
  expect(history).toHaveBeenCalledTimes(1)
  expect(screen.getByText(phone.client_label)).toBeTruthy()
  confirm()

  expect(await screen.findByText('Signed out of Chrome on Android.')).toBeTruthy()
  expect(await screen.findByText(tablet.client_label)).toBeTruthy()
  expect(screen.queryByText(phone.client_label)).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Sign out all other sessions' })).toBeNull()
  expect(fetch.mock.calls[2][0]).toMatch(
    new RegExp('/auth/sessions/others/' + phone.reference + '$'),
  )
  expect(fetch.mock.calls[2][1]).toMatchObject({ method: 'DELETE', credentials: 'include' })
  expect(fetch.mock.calls[3][0]).toMatch(/\/auth\/sessions$/)
  expect(history).toHaveBeenCalledTimes(2)
})

it('refreshes a stale list if a session ends during confirmation', async () => {
  show({ ...alone, others: [phone] })
    .mockResolvedValueOnce(Response.json({}, { status: 404 }))
    .mockResolvedValueOnce(Response.json(alone))

  fireEvent.click(await screen.findByRole('button', { name: /^Sign out of Chrome/ }))
  confirm()

  expect(await screen.findByText('That session had already ended.')).toBeTruthy()
  expect(await screen.findByText('No other active sessions.')).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('sends a single bulk request and lets the user retry a failed refresh', async () => {
  let finish!: (response: Response) => void
  const saving = new Promise<Response>((resolve) => {
    finish = resolve
  })
  const fetch = show({ ...alone, others: [phone, tablet] })
    .mockReturnValueOnce(saving)
    .mockResolvedValueOnce(Response.json({ detail: 'Could not refresh' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json(alone))

  fireEvent.click(await screen.findByRole('button', { name: 'Sign out all other sessions' }))
  confirm('Sign out all others')
  expect(screen.getByRole('button', { name: 'Saving…' }).hasAttribute('disabled')).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1][0]).toMatch(/\/auth\/sessions\/others$/)
  expect(fetch.mock.calls[1][1]).toMatchObject({ method: 'DELETE' })
  finish(new Response(null, { status: 204 }))

  expect(await screen.findByText('Signed out of all other sessions.')).toBeTruthy()
  expect((await screen.findByRole('alert')).textContent).toBe('Could not refresh')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No other active sessions.')).toBeTruthy()
  expect(fetch.mock.calls[3][0]).toMatch(/\/auth\/sessions$/)
})

it('reloads sessions and activity after changing the password', async () => {
  const history = vi.fn(() => Response.json({ available: true, items: [], total: 0 }))
  const fetch = show({ ...alone, others: [phone] }, history)
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json(alone))
  expect(await screen.findByText(phone.client_label)).toBeTruthy()
  const next = crypto.randomUUID()
  fireEvent.change(screen.getByLabelText('Current password'), {
    target: { value: crypto.randomUUID() },
  })
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: next } })
  fireEvent.change(screen.getByLabelText('New password again'), { target: { value: next } })
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }))

  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
  expect(fetch.mock.calls[1][0]).toMatch(/\/auth\/password$/)
  expect(fetch.mock.calls[2][0]).toMatch(/\/auth\/sessions$/)
  expect(await screen.findByText('No other active sessions.')).toBeTruthy()
  expect(history).toHaveBeenCalledTimes(2)
})
