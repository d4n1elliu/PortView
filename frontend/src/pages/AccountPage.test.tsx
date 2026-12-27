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

const defaults = { weekly: null, monthly: null, timezone: 'Australia/Sydney', available: true }
const scheduled = { next_attempt_at: '2026-12-20T21:00:00Z', last_sent_at: '2026-12-13T21:00:00Z' }

function show(
  alerts: (url: string, init: RequestInit) => Promise<Response>,
  reports: (url: string, init: RequestInit) => Promise<Response> = async () =>
    Response.json(defaults),
) {
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (url.endsWith('/portfolio/health/preferences')) {
      return Promise.resolve(Response.json({ can_manage: false }))
    }
    if (url.includes('/auth/security-activity?')) {
      return Promise.resolve(Response.json({ available: true, items: [], total: 0 }))
    }
    if (url.endsWith('/auth/passkeys')) {
      return Promise.resolve(
        Response.json({ can_manage: false, passkeys: [], recovery_codes_remaining: 0 }),
      )
    }
    if (url.endsWith('/auth/sessions')) {
      return Promise.resolve(
        Response.json({
          current: {
            client_label: 'Chrome on Linux',
            created_at: '2026-12-20T10:00:00Z',
            expires_at: '2026-12-20T18:00:00Z',
          },
          others: [],
          can_manage: true,
        }),
      )
    }
    return url.endsWith('/portfolio/reports') ? reports(url, init) : alerts(url, init)
  })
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
  expect(await screen.findByText('No other active sessions.')).toBeTruthy()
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

it('saves one report frequency at a time and shows dates in the market time zone', async () => {
  let confirm!: (response: Response) => void
  const saving = new Promise<Response>((resolve) => {
    confirm = resolve
  })
  const reports = vi
    .fn()
    .mockResolvedValueOnce(Response.json(defaults))
    .mockReturnValueOnce(saving)
    .mockResolvedValueOnce(Response.json({ ...defaults, weekly: scheduled, monthly: scheduled }))
    .mockResolvedValueOnce(Response.json({ ...defaults, monthly: scheduled }))
  const alerts = vi.fn().mockResolvedValueOnce(settings(true))
  show(alerts, reports)
  const weekly = await screen.findByRole('switch', { name: 'Weekly report' })
  expect(screen.getByRole('link', { name: 'Preview and history' }).getAttribute('href')).toBe(
    ROUTES.reports,
  )
  const monthly = screen.getByRole('switch', { name: 'Monthly report' })
  expect(screen.getByText(/Australia\/Sydney/)).toBeTruthy()
  expect(reports).toHaveBeenCalledTimes(1)
  expect(weekly.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(weekly)
  expect(weekly.getAttribute('aria-busy')).toBe('true')
  expect(monthly.hasAttribute('disabled')).toBe(true)
  fireEvent.click(monthly)
  expect(reports).toHaveBeenCalledTimes(2)
  confirm(Response.json({ ...defaults, weekly: scheduled }))
  expect(await screen.findByText(/Next scheduled email.*21 Dec 2026.*8:00/)).toBeTruthy()
  expect(screen.getByText(/Last sent.*14 Dec 2026/)).toBeTruthy()
  expect(weekly.getAttribute('aria-checked')).toBe('true')
  fireEvent.click(monthly)
  await waitFor(() => expect(monthly.getAttribute('aria-checked')).toBe('true'))
  fireEvent.click(weekly)
  await waitFor(() => expect(weekly.getAttribute('aria-checked')).toBe('false'))
  expect(monthly.getAttribute('aria-checked')).toBe('true')
  expect(alerts).toHaveBeenCalledTimes(1)
  expect((await emailSwitch()).getAttribute('aria-checked')).toBe('true')
  for (const [i, frequency] of ['weekly', 'monthly', 'weekly'].entries()) {
    expect(reports.mock.calls[i + 1][0]).toMatch(/\/portfolio\/reports$/)
    expect(reports.mock.calls[i + 1][1]).toMatchObject({
      method: 'PUT',
      credentials: 'include',
      body: JSON.stringify({ frequency, enabled: i !== 2 }),
    })
  }
})

it('lets users retry loading and cancel a report while sending is paused', async () => {
  const reports = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ detail: 'Could not load reports' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...defaults, weekly: scheduled, available: false }))
    .mockResolvedValueOnce(Response.json({ detail: 'Could not save reports' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...defaults, available: false }))
  show(vi.fn().mockResolvedValueOnce(settings(false)), reports)
  expect(await screen.findByText('Could not load reports')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  const weekly = await screen.findByRole('switch', { name: 'Weekly report' })
  expect(screen.getByRole('switch', { name: 'Monthly report' }).hasAttribute('disabled')).toBe(true)
  expect(screen.queryByText(/Next scheduled email/)).toBeNull()
  fireEvent.click(weekly)
  expect(await screen.findByText('Could not save reports')).toBeTruthy()
  expect(weekly.getAttribute('aria-checked')).toBe('true')
  fireEvent.click(weekly)
  expect(await screen.findByText(/Report emails are unavailable/)).toBeTruthy()
  expect(weekly.hasAttribute('disabled')).toBe(true)
  expect(screen.queryByRole('alert')).toBeNull()
})
