// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import { AuthContext } from '../lib/auth'
import { ROUTES } from '../routes'
import AccountPage from './AccountPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function show(fetch: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('matchMedia', () => new EventTarget())
  render(
    <MemoryRouter initialEntries={[ROUTES.account]}>
      <AuthContext
        value={{
          state: {
            status: 'signedIn',
            user: {
              name: 'Alex',
              email: 'alex@example.com',
              role: 'analyst',
              permissions: [],
              ai_enabled: false,
            },
          },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <AccountPage />
      </AuthContext>
    </MemoryRouter>,
  )
}

function settings(enabled: boolean, available = true) {
  return Response.json({ enabled, available })
}

function emailSwitch() {
  return screen.findByRole('switch', { name: 'Price alert emails' })
}

it('only saves the preference after a click and waits for each confirmation', async () => {
  let confirm!: (response: Response) => void
  const saving = new Promise<Response>((resolve) => {
    confirm = resolve
  })
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(settings(false))
    .mockReturnValueOnce(saving)
    .mockResolvedValueOnce(settings(false))
  show(fetch)
  const toggle = await emailSwitch()
  expect(screen.getByText('Send to alex@example.com')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Alert history' }).getAttribute('href')).toBe(
    ROUTES.priceAlerts,
  )
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][0]).toMatch(/\/watchlist\/alerts\/email$/)
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(toggle)
  expect(toggle.hasAttribute('disabled')).toBe(true)
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(toggle)
  expect(fetch).toHaveBeenCalledTimes(2)
  confirm(settings(true))
  await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'))
  fireEvent.click(toggle)
  await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'))
  for (const [index, enabled] of [true, false].entries()) {
    expect(fetch.mock.calls[index + 1][0]).toMatch(/\/watchlist\/alerts\/email$/)
    expect(fetch.mock.calls[index + 1][1]).toMatchObject({
      credentials: 'include',
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    })
  }
})

it('keeps the saved preference after a failure and lets the user retry', async () => {
  show(
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ detail: 'Offline' }, { status: 503 }))
      .mockResolvedValueOnce(settings(true))
      .mockResolvedValueOnce(Response.json({ detail: 'Save failed' }, { status: 503 }))
      .mockResolvedValueOnce(settings(false)),
  )
  expect((await screen.findByRole('alert')).textContent).toBe('Offline')
  expect(screen.getByRole('button', { name: 'Change password' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  const toggle = await emailSwitch()
  fireEvent.click(toggle)
  expect((await screen.findByRole('alert')).textContent).toBe('Save failed')
  expect(toggle.getAttribute('aria-checked')).toBe('true')
  fireEvent.click(toggle)
  await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'))
  expect(screen.queryByRole('alert')).toBeNull()
})

it('allows opting out while mail is paused and blocks re-enabling it', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(settings(true, false))
    .mockResolvedValueOnce(settings(false, false))
  show(fetch)
  const toggle = await emailSwitch()
  expect(screen.getByText(/delivery is paused/)).toBeTruthy()
  fireEvent.click(toggle)
  expect(await screen.findByText(/delivery is unavailable/)).toBeTruthy()
  expect(toggle.hasAttribute('disabled')).toBe(true)
  fireEvent.click(toggle)
  expect(fetch).toHaveBeenCalledTimes(2)
})
