// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '../App'
import type { User } from '../api/types'
import { APP_NAME } from '../config'
import { ROUTES } from '../routes'

const user: User = {
  name: 'Alex Morgan',
  email: 'alex@example.com',
  role: 'portfolio_manager',
  permissions: ['export_trades'],
  ai_enabled: true,
}

function renderAt(path: string, login: Response) {
  window.history.replaceState(null, '', path)
  vi.stubGlobal('matchMedia', () => new EventTarget())
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/auth/me')) return Response.json({}, { status: 401 })
    if (url.endsWith('/auth/login')) return login
    if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 })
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
  window.history.replaceState(null, '', '/')
})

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
    expect(screen.queryByRole('navigation')).toBeNull()

    signIn()
    expect(await screen.findByText('No income recorded yet.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Income', level: 1 })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('Income')
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByText('Sign in to view Income.')).toBeNull()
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
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})
