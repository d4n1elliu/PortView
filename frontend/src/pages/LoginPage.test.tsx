// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '../App'
import type { User } from '../api/types'
import { APP_NAME } from '../config'
import { ROUTES } from '../routes'

const authenticate = vi.hoisted(() => vi.fn())
vi.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: () => true,
  startAuthentication: authenticate,
}))

const user: User = {
  name: 'Alex Morgan',
  email: 'alex@example.com',
  role: 'portfolio_manager',
  permissions: ['export_trades'],
  ai_enabled: true,
}

function renderAt(path: string, login: Response, verify?: (body: unknown) => Response) {
  window.history.replaceState(null, '', path)
  vi.stubGlobal('matchMedia', () => new EventTarget())
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/me')) return Response.json({}, { status: 401 })
    if (url.endsWith('/auth/login')) return login
    if (url.endsWith('/auth/login/verify') && verify) return verify(JSON.parse(String(init.body)))
    if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 })
    if (url.endsWith('/notifications/unread')) return Response.json({ unread: 2 })
    if (url.endsWith('/securities')) return Response.json([])
    if (url.includes('/income?')) {
      return Response.json({ total: 0, items: [], totals: [], years: [], offset: 0, limit: 25 })
    }
    throw new Error(`Unexpected request to ${url}`)
  })
  render(<App />)
}

afterEach(() => {
  cleanup()
  authenticate.mockReset()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

function expectOnlyLegalNavigation() {
  const legal = screen.getByRole('navigation', { name: 'Legal' })
  expect(screen.getAllByRole('navigation')).toEqual([legal])
  expect(Array.from(legal.querySelectorAll('a'), (link) => link.pathname)).toEqual([
    '/privacy',
    '/terms',
    '/disclaimer',
  ])
}

function signIn() {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

describe('Sign in', () => {
  it('returns to the requested page and clears the destination on sign-out', async () => {
    renderAt(ROUTES.income, Response.json(user))
    expect(await screen.findByText('Sign in to view Income.')).toBeTruthy()
    expect(screen.getByRole('banner').textContent).toContain(APP_NAME)
    expectOnlyLegalNavigation()
    expect(screen.queryByRole('button', { name: /Notifications/ })).toBeNull()

    signIn()
    expect(await screen.findByText('No income recorded yet.')).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Income', level: 1 })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('Income')
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expectOnlyLegalNavigation()
    expect(screen.queryByText('Sign in to view Income.')).toBeNull()
    expect(screen.queryByRole('button', { name: /Notifications/ })).toBeNull()
  })

  it('keeps the email and refocuses the empty password field after a failed sign-in', async () => {
    const detail = 'Incorrect email or password.'
    renderAt(ROUTES.login, Response.json({ detail }, { status: 401 }))
    await screen.findByLabelText('Email')
    signIn()

    expect((await screen.findByRole('alert')).textContent).toContain(detail)
    expect(screen.getByLabelText('Email')).toHaveProperty('value', user.email)
    expect(screen.getByLabelText('Password')).toHaveProperty('value', '')
    expect(document.activeElement).toBe(screen.getByLabelText('Password'))
    expectOnlyLegalNavigation()
  })
})

describe('Two-factor sign-in', () => {
  const challenge = {
    challenge_id: crypto.randomUUID(),
    authentication_options: { challenge: crypto.randomUUID() },
  }

  async function start(verify: (body: unknown) => Response, supported = true) {
    vi.stubGlobal('isSecureContext', supported)
    renderAt(ROUTES.income, Response.json(challenge), verify)
    await screen.findByLabelText('Email')
    signIn()
    await screen.findByRole('heading', { name: 'Verify your sign-in' })
    expect(screen.queryByLabelText('Password')).toBeNull()
    expectOnlyLegalNavigation()
  }

  it('waits for verification, keeps a cancelled prompt retryable and restores the requested page', async () => {
    const credential = { id: crypto.randomUUID() }
    authenticate
      .mockRejectedValueOnce(new DOMException('Private detail', 'NotAllowedError'))
      .mockResolvedValueOnce(credential)
    const verify = vi.fn(() => Response.json({ user, replacement_code: null }))
    await start(verify)
    const button = screen.getByRole('button', { name: 'Verify passkey' })
    fireEvent.click(button)
    expect((await screen.findByRole('alert')).textContent).toContain('cancelled')
    expect(screen.queryByText(/Private detail/)).toBeNull()
    expect(verify).not.toHaveBeenCalled()
    fireEvent.click(button)
    expect(await screen.findByText('No income recorded yet.')).toBeTruthy()
    expect(authenticate).toHaveBeenCalledWith({ optionsJSON: challenge.authentication_options })
    expect(verify).toHaveBeenCalledExactlyOnceWith({
      challenge_id: challenge.challenge_id,
      credential,
    })
  })

  it('allows recovery without browser support and shows the replacement once', async () => {
    const code = crypto.randomUUID()
    const replacement = crypto.randomUUID()
    const verify = vi.fn(() => Response.json({ user, replacement_code: replacement }))
    await start(verify, false)
    expect(screen.queryByRole('button', { name: 'Verify passkey' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Recovery code'), {
      target: { value: ' ' + code + ' ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }))
    expect(await screen.findByText(replacement)).toBeTruthy()
    expect(screen.getByRole('link', { name: /Privacy Policy/ }).getAttribute('target')).toBe(
      '_blank',
    )
    expect(verify).toHaveBeenCalledExactlyOnceWith({
      challenge_id: challenge.challenge_id,
      recovery_code: code,
    })
    expect(authenticate).not.toHaveBeenCalled()
    expect(window.location.href).not.toContain(code)
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('No income recorded yet.')).toBeTruthy()
    expect(screen.queryByText(replacement)).toBeNull()
  })

  it('discards an expired challenge and asks for the password again', async () => {
    await start(() => Response.json({ detail: 'Verification expired.' }, { status: 410 }))
    fireEvent.click(screen.getByRole('button', { name: 'Use a recovery code' }))
    fireEvent.change(screen.getByLabelText('Recovery code'), {
      target: { value: crypto.randomUUID() },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Verification expired.')
    expect(screen.getByLabelText('Password')).toHaveProperty('value', '')
    expect(screen.getByLabelText('Email')).toHaveProperty('value', user.email)
    expectOnlyLegalNavigation()
  })

  it('lets the user abandon a challenge without submitting either factor again', async () => {
    const verify = vi.fn()
    await start(verify)
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(screen.getByLabelText('Password')).toHaveProperty('value', '')
    expect(verify).not.toHaveBeenCalled()
    expect(authenticate).not.toHaveBeenCalled()
  })
})
