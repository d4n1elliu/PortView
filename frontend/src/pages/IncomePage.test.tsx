// @vitest-environment jsdom

import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import { AuthContext } from '../lib/auth'
import type { User } from '../api/types'
import IncomePage from './IncomePage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderIncome(operations: boolean) {
  const user: User = {
    name: 'Test',
    email: 'user@example.com',
    role: operations ? 'operations' : 'analyst',
    permissions: operations ? ['import_trades'] : [],
    ai_enabled: false,
  }
  const item = {
    id: 1,
    ticker: 'BHP',
    amount: '35.90',
    currency: 'AUD',
    kind: 'dividend',
    paid_on: '2026-03-15',
    recorded_by: 'Operations',
  }
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith('/securities')) return Response.json([{ ticker: 'BHP', currency: 'AUD' }])
    const filtered = url.includes('year=2025')
    return Response.json({
      years: [2026, 2025],
      limit: 25,
      total: filtered ? 0 : 1,
      offset: 0,
      items: filtered ? [] : [item],
      totals: filtered
        ? []
        : [{ currency: 'AUD', dividends: '35.90', distributions: '0', total: '35.90' }],
    })
  })
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('matchMedia', () => new EventTarget())
  render(
    <MemoryRouter>
      <AuthContext
        value={{
          state: { status: 'signedIn', user },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <IncomePage />
      </AuthContext>
    </MemoryRouter>,
  )
  return fetch
}

it('shows payments and filter totals without write controls for analysts', async () => {
  const fetch = renderIncome(false)
  expect(await screen.findByText('Total income (AUD)')).toBeTruthy()
  expect(screen.getByText('AUD $35.90')).toBeTruthy()
  expect(screen.queryByText('Record income')).toBeNull()
  expect(screen.queryByText('Void')).toBeNull()
  fireEvent.change(screen.getByLabelText('Calendar year'), { target: { value: '2025' } })
  expect(await screen.findByText('No payments match these filters.')).toBeTruthy()
  expect(fetch.mock.calls.at(-1)?.[0]).toContain('year=2025')
  expect(screen.queryByText('Total income (AUD)')).toBeNull()
  fireEvent.click(screen.getByText('Clear filters'))
  expect(await screen.findByText('Total income (AUD)')).toBeTruthy()
})

it('offers recording and voiding to Operations', async () => {
  renderIncome(true)
  expect(await screen.findByRole('button', { name: 'Void BHP payment 1' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Record income' }).hasAttribute('disabled')).toBe(false)
})
