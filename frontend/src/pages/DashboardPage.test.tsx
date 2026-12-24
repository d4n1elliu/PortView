// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Holding } from '../api/types'
import { AuthContext } from '../lib/auth'
import { makeUnpricedHolding } from '../testing/holdings'
import DashboardPage from './DashboardPage'

afterEach(cleanup)

function renderDashboard(holdings: Holding[]) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(holdings)))
  render(
    <MemoryRouter>
      <AuthContext value={{ state: { status: 'signedOut' }, signIn: vi.fn(), signOut: vi.fn() }}>
        <DashboardPage />
      </AuthContext>
    </MemoryRouter>,
  )
}

describe('Dashboard trade warnings', () => {
  it('links to the affected securities even when no priced positions remain', async () => {
    renderDashboard([
      makeUnpricedHolding({ ticker: 'BHP', quantity: '0', oversold_quantity: '1.000000' }),
      makeUnpricedHolding({ ticker: 'TLS', quantity: '2', oversold_quantity: '0.000001' }),
      makeUnpricedHolding({ ticker: 'CBA' }),
    ])

    const warning = await screen.findByRole('status')
    expect(warning.textContent).toContain('1 unit oversold')
    expect(warning.textContent).toContain('0.000001 units oversold')
    expect(warning.textContent).not.toContain('CBA')
    expect(within(warning).getByRole('link', { name: 'BHP' }).getAttribute('href')).toBe(
      '/securities/BHP',
    )
    expect(screen.queryByText('Import trades')).toBeNull()
  })

  it('keeps the import prompt and shows no warning for a new portfolio', async () => {
    renderDashboard([])

    expect(await screen.findByRole('link', { name: 'Import trades' })).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
