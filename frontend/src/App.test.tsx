// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import App from './App'
import { formatDate } from './lib/format'
import { ROUTES } from './routes'

const loads = vi.hoisted(() => ({
  reports: vi.fn(),
  assistant: vi.fn(),
  watchlist: vi.fn(),
}))

vi.mock('./pages/ReportsPage', () => {
  loads.reports()
  return { default: () => <h1>Reports</h1> }
})
vi.mock('./pages/AssistantStatusPage', () => {
  loads.assistant()
  return { default: () => <h1>Assistant</h1> }
})
vi.mock('./pages/DashboardPage', () => ({ default: () => <h1>Dashboard</h1> }))
vi.mock('./pages/PasswordRecovery', () => ({
  ForgotPasswordPage: () => {
    throw new Error('private render details')
  },
  ResetPasswordPage: () => null,
}))
vi.mock('./pages/WatchlistPage', async () => {
  await loads.watchlist()
  throw new Error('Missing page chunk')
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

it.each([
  ['/privacy', 'Privacy Policy', 'Cookies'],
  ['/terms', 'Terms of Use', 'Using your account'],
  ['/disclaimer', 'Financial Disclaimer', 'A simulated portfolio'],
])('serves %s without requesting a session or portfolio data', async (path, title, section) => {
  window.history.replaceState(null, '', path)
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(<App />)

  const heading = await screen.findByRole('heading', { name: title, level: 1 })
  expect(document.activeElement).toBe(heading)
  expect(document.title).toBe(title + ' | PortView')
  expect(screen.getByRole('heading', { name: section, level: 2 })).toBeTruthy()
  expect(screen.getByRole('link', { current: 'page' }).getAttribute('href')).toBe(path)
  expect(screen.getByText(/Last updated/).querySelector('time')?.dateTime).toMatch(
    /^\d{4}-\d\d-\d\d$/,
  )
  expect(fetch).not.toHaveBeenCalled()
})

function visit(path: string, signedIn = true) {
  window.history.replaceState(null, '', path)
  const user = { name: 'Test', role: 'analyst', permissions: [], ai_enabled: false }
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/notifications/unread')) return Response.json({ unread: 0 })
    return signedIn || url.endsWith('/auth/login')
      ? Response.json(user)
      : new Response(null, { status: 401 })
  })
  render(<App />, { onCaughtError: vi.fn() })
}

it('offers the demo, registration and sign-in on the public homepage', async () => {
  visit(ROUTES.landing, false)
  const demo = await screen.findByRole('link', { name: 'Explore demo' })
  expect(demo.getAttribute('href')).toBe(ROUTES.demo)
  expect(screen.getByRole('link', { name: 'Create account' }).getAttribute('href')).toBe(
    ROUTES.createAccount,
  )
  expect(document.title).toBe('Portfolio analytics for Australian shares | PortView')
  expect(window.location.pathname).toBe('/')
  fireEvent.click(screen.getByRole('link', { name: 'Sign in' }))
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
  expect(window.location.pathname).toBe(ROUTES.login)
  fireEvent.click(screen.getByRole('link', { name: 'PortView home' }))
  expect(await screen.findByRole('link', { name: 'Explore demo' })).toBeTruthy()
})

it('keeps the public preview available through a slow or failed session check', async () => {
  let fail!: (error: Error) => void
  const session = new Promise<Response>((_, reject) => {
    fail = reject
  })
  const request = vi.fn(() => session)
  vi.stubGlobal('fetch', request)
  window.history.replaceState(null, '', '/#features')
  render(<App />)
  const features = await screen.findByRole('region', { name: 'Portfolio features' })
  expect(document.activeElement).toBe(features)
  await act(async () => fail(new TypeError('Network unavailable')))
  expect(screen.getByRole('link', { name: 'Explore demo' })).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(request).toHaveBeenCalledTimes(1)
  expect(request).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/me$/), expect.anything())
})

it('takes a returning member straight to their dashboard from the root', async () => {
  visit(ROUTES.landing)
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy()
  expect(window.location.pathname).toBe(ROUTES.dashboard)
  expect(screen.queryByRole('link', { name: 'Explore demo' })).toBeNull()
})

it('keeps the preview gain, start date and chart in sync with each demo period', async () => {
  visit(ROUTES.landing, false)
  const gain = await screen.findByText(/\+\$7,420\.00/)
  expect(gain.textContent).toContain('+7.4%')
  for (const [period, start, change, last] of [
    [/3 months/, '2026-03-31', '+$3,370.00 (+3.2%)', '6'],
    [/6 months/, '2025-12-31', '+$3,170.00 (+3.0%)', '12'],
    [/1 year/, '2025-06-30', '+$7,420.00 (+7.4%)', '24'],
  ] as const) {
    const button = screen.getByRole('button', { name: period })
    fireEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    const status = screen.getByRole('status')
    expect(status.textContent).toContain(change)
    expect(status.textContent).toContain(formatDate(start) + ' – ' + formatDate('2026-06-30'))
    const slider = screen.getByRole('slider') as HTMLInputElement
    expect(slider.value).toBe(last)
    fireEvent.change(slider, { target: { value: '0' } })
    expect(slider.getAttribute('aria-valuetext')).toContain(formatDate(start))
  }
})

it('preserves the report destination without loading the page before sign-in', async () => {
  visit(ROUTES.reports + '?view=history', false)
  expect(await screen.findByText('Sign in to view Portfolio reports.')).toBeTruthy()
  expect(window.location.pathname).toBe(ROUTES.login)
  expect(loads.reports).not.toHaveBeenCalled()

  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('heading', { name: 'Reports' })).toBeTruthy()
  expect(window.location.pathname + window.location.search).toBe(ROUTES.reports + '?view=history')
})

it('redirects to the dashboard without loading disabled AI pages', async () => {
  visit(ROUTES.assistant)
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy()
  expect(loads.assistant).not.toHaveBeenCalled()
})

it('offers recovery outside the signed-in pages without exposing render errors', async () => {
  visit(ROUTES.forgotPassword, false)
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('This page couldn’t open')
  expect(alert.textContent).not.toContain('private render details')
  expect(screen.getByRole('button', { name: 'Reload page' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Go to dashboard' }).getAttribute('href')).toBe(
    ROUTES.dashboard,
  )
})

it('retries an unavailable session check without treating it as a sign-out', async () => {
  window.history.replaceState(null, '', ROUTES.dashboard)
  const request = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(Response.json({ name: 'Test', role: 'analyst', permissions: [] }))
    .mockResolvedValueOnce(Response.json({ unread: 0 }))
  vi.stubGlobal('fetch', request)
  render(<App />)

  expect((await screen.findByRole('alert')).textContent).toContain('Check your connection')
  expect(request).toHaveBeenCalledTimes(1)
  expect(window.location.pathname).toBe(ROUTES.dashboard)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy()
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3))
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    expect.stringMatching(/\/auth\/me$/),
    expect.stringMatching(/\/auth\/me$/),
    expect.stringMatching(/\/notifications\/unread$/),
  ])
})

it('shows progress and keeps navigation usable if a page download fails', async () => {
  let finish!: () => void
  loads.watchlist.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  visit(ROUTES.watchlist)
  expect(await screen.findByText('Loading page…')).toBeTruthy()
  finish()
  expect((await screen.findByRole('alert')).textContent).toContain('reload PortView')
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})
