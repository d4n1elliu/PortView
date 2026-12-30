// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { User } from '../api/types'
import { AuthContext } from '../lib/auth'
import type { AuthState } from '../lib/auth'
import { ROUTES } from '../routes'
import PageLayout from './PageLayout'

const user: User = {
  name: 'Alex Morgan',
  email: 'alex@example.com',
  role: 'portfolio_manager',
  permissions: ['export_trades'],
  ai_enabled: true,
}

function renderPage(state: AuthState = { status: 'signedIn', user }) {
  const signOut = vi.fn()
  render(
    <MemoryRouter initialEntries={[ROUTES.dashboard]}>
      <AuthContext value={{ state, signIn: vi.fn(), signOut, resetPassword: vi.fn() }}>
        <PageLayout>
          <button type="button">Page action</button>
        </PageLayout>
      </AuthContext>
    </MemoryRouter>,
  )
  return { signOut }
}

function menuButton() {
  return screen.getByRole('button', { name: 'Menu' })
}

function expanded() {
  return menuButton().getAttribute('aria-expanded')
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Header navigation', () => {
  it('shares one set of page links and account controls with the menu button', () => {
    const { signOut } = renderPage()
    expect(expanded()).toBe('false')
    fireEvent.click(menuButton())
    expect(expanded()).toBe('true')

    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(nav.parentElement?.id).toBe(menuButton().getAttribute('aria-controls'))
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([
      'Dashboard',
      'Holdings',
      'Watchlist',
      'Allocation',
      'Trades',
      'Income',
      'Cash',
      'Assistant',
      'Research',
    ])
    expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('Dashboard')
    expect(
      screen
        .getByRole('link', { name: 'Account for Alex Morgan Portfolio Manager' })
        .getAttribute('href'),
    ).toBe(ROUTES.account)
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(signOut).toHaveBeenCalledTimes(1)
  })

  it('omits Assistant and Research when AI is disabled', () => {
    renderPage({ status: 'signedIn', user: { ...user, ai_enabled: false } })
    fireEvent.click(menuButton())
    expect(screen.queryByText('Assistant')).toBeNull()
    expect(screen.queryByText('Research')).toBeNull()
    expect(screen.getByRole('link', { name: 'Trades' })).toBeTruthy()
  })

  it.each(['loading', 'signedOut'] as const)('shows only legal navigation while %s', (status) => {
    renderPage({ status })
    const footer = within(screen.getByRole('contentinfo'))
    expect(screen.getAllByRole('navigation')).toEqual([
      footer.getByRole('navigation', { name: 'Legal' }),
    ])
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Search PortView/ })).toBeNull()
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
  })

  it('returns focus to the button on Escape and lets the button close the menu', () => {
    renderPage()
    fireEvent.click(menuButton())
    const trades = screen.getByRole('link', { name: 'Trades' })
    trades.focus()
    fireEvent.keyDown(trades, { key: 'Escape' })
    expect(expanded()).toBe('false')
    expect(document.activeElement).toBe(menuButton())
    fireEvent.click(menuButton())
    fireEvent.click(menuButton())
    expect(expanded()).toBe('false')
  })

  it('closes when a pointer or keyboard focus moves outside the header controls', () => {
    renderPage()
    const outside = screen.getByRole('button', { name: 'Page action' })
    fireEvent.click(menuButton())
    fireEvent.pointerDown(outside)
    expect(expanded()).toBe('false')
    fireEvent.click(menuButton())
    fireEvent.focusIn(outside)
    expect(expanded()).toBe('false')
  })

  it('closes on navigation, including a link to the current page', () => {
    renderPage()
    for (const name of ['Dashboard', 'Research', 'Account for Alex Morgan Portfolio Manager']) {
      fireEvent.click(menuButton())
      fireEvent.click(screen.getByRole('link', { name }))
      expect(expanded()).toBe('false')
    }
  })

  it('resets the menu when its button is hidden by a layout change', () => {
    let resize!: (entries: { contentRect: { width: number } }[]) => void
    const observe = vi.fn()
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: typeof resize) {
          resize = callback
        }
        observe = observe
        disconnect = disconnect
      },
    )
    renderPage()
    fireEvent.click(menuButton())
    expect(observe).toHaveBeenCalledWith(menuButton())
    act(() => resize([{ contentRect: { width: 44 } }]))
    expect(expanded()).toBe('true')
    act(() => resize([{ contentRect: { width: 0 } }]))
    expect(expanded()).toBe('false')
    expect(disconnect).toHaveBeenCalledOnce()
  })
})
