// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { CatalogueEntry } from '../api/securities'
import type { User } from '../api/types'
import { AuthContext } from '../lib/auth'
import CataloguePage from './CataloguePage'

const bhp: CatalogueEntry = {
  id: 1,
  ticker: 'BHP',
  name: 'BHP Group',
  sector: 'Materials',
  asset_class: 'Equity',
  currency: 'AUD',
  revision: 3,
  close: '42.50',
  price_status: 'current',
  price_date: '2026-02-02',
  benchmark: false,
  archived_at: null,
}
const fund: CatalogueEntry = {
  ...bhp,
  id: 2,
  ticker: 'VAS',
  name: 'Index Fund',
  sector: 'Diversified',
  asset_class: 'ETF',
  benchmark: true,
  close: null,
  price_date: null,
  price_status: 'missing',
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function show(rows: CatalogueEntry[], operations = true) {
  const user: User = {
    name: 'Test',
    email: 'test@example.com',
    ai_enabled: false,
    role: operations ? 'operations' : 'analyst',
    permissions: operations ? ['manage_securities', 'import_trades'] : [],
  }
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  const load = vi.fn(() => Response.json(rows))
  const write = vi.fn(async (_url: string, _body: unknown) => Response.json(bhp))
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/securities/catalogue')) return load()
    return write(url, JSON.parse(String(init.body)))
  })
  render(
    <MemoryRouter initialEntries={['/securities']}>
      <AuthContext
        value={{
          state: { status: 'signedIn', user },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <CataloguePage />
      </AuthContext>
    </MemoryRouter>,
  )
  return { load, write }
}

function fill(label: string, value: string) {
  fireEvent.change(within(screen.getByRole('dialog')).getByLabelText(label), { target: { value } })
}

it('filters price gaps and searches the shared catalogue without granting write access', async () => {
  show([bhp, fund, { ...bhp, ticker: 'TLS', id: 3, name: 'Telstra', price_status: 'stale' }], false)
  expect((await screen.findByRole('link', { name: 'BHP' })).getAttribute('href')).toBe(
    '/securities/BHP',
  )
  expect(screen.queryByText('Add security')).toBeNull()
  expect(screen.queryByText('Edit')).toBeNull()
  expect(screen.queryByText('Archive')).toBeNull()
  expect(screen.getByText('Missing or stale prices (2)')).toBeTruthy()
  fireEvent.change(screen.getByRole('combobox', { name: 'View' }), { target: { value: 'review' } })
  expect(screen.queryByText('BHP')).toBeNull()
  expect(screen.getByText('Missing')).toBeTruthy()
  expect(screen.getByText('Stale')).toBeTruthy()
  const search = screen.getByLabelText('Search securities')
  fireEvent.change(search, { target: { value: 'vas.ax' } })
  expect(screen.getByText('Index Fund')).toBeTruthy()
  expect(screen.queryByText('Telstra')).toBeNull()
  fireEvent.change(search, { target: { value: 'unknown' } })
  expect(screen.getByText('No securities match your search.')).toBeTruthy()
})

it('keeps the selected cards and search when retrying a failed catalogue refresh', async () => {
  const { load, write } = show([bhp, fund], false)
  fireEvent.click(await screen.findByRole('button', { name: 'Cards' }))
  fireEvent.change(screen.getByLabelText('Search securities'), { target: { value: 'bhp.ax' } })
  const currentPrices = () =>
    within(screen.getByRole('group', { name: 'Price coverage' })).getByRole('button', {
      name: /Current prices/,
    })
  fireEvent.click(currentPrices())
  const list = () => within(screen.getByRole('list', { name: 'Securities in the catalogue' }))
  expect(list().getByText('$42.50')).toBeTruthy()
  expect(load).toHaveBeenCalledTimes(1)
  load.mockReturnValueOnce(Response.json({}, { status: 503 }))
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  const retry = await screen.findByRole('button', { name: 'Try again' })
  load.mockReturnValueOnce(Response.json([{ ...bhp, close: '42.123456' }, fund]))
  fireEvent.click(retry)
  expect(await screen.findByDisplayValue('bhp.ax')).toBeTruthy()
  expect(list().getByText('$42.123456')).toBeTruthy()
  expect(list().queryByText('VAS')).toBeNull()
  expect(currentPrices().getAttribute('aria-pressed')).toBe('true')
  expect(load).toHaveBeenCalledTimes(3)
  expect(write).not.toHaveBeenCalled()
})

it('distinguishes an empty catalogue from a complete set of current prices', async () => {
  const { load } = show([])
  expect(await screen.findByText(/The catalogue is empty/)).toBeTruthy()
  expect(screen.queryByText(/NaN/)).toBeNull()
  load.mockReturnValueOnce(Response.json([bhp]))
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText('100.0% current')).toBeTruthy()
  fireEvent.change(screen.getByRole('combobox', { name: 'View' }), { target: { value: 'review' } })
  expect(screen.getByText('No active securities have missing or stale prices.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(screen.getByRole('link', { name: 'BHP' })).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByLabelText('Search securities'))
})

it('checks the ASX code, saves the canonical ticker and links to trade entry and watchlist', async () => {
  const { load, write } = show([])
  fireEvent.click(await screen.findByText('Add security'))
  const dialog = within(screen.getByRole('dialog'))
  fill('Security name', bhp.name)
  fill('Sector', bhp.sector)
  fill('ASX ticker', 'BHP.NZ')
  fireEvent.click(dialog.getByText('Add security'))
  expect(await dialog.findByText(/Enter an ASX ticker/)).toBeTruthy()
  expect(write).not.toHaveBeenCalled()
  fill('ASX ticker', 'bhp.ax')
  expect(dialog.getByText('Yahoo symbol BHP.AX · AUD')).toBeTruthy()
  load.mockReturnValueOnce(Response.json([bhp]))
  fireEvent.click(dialog.getByText('Add security'))
  expect(await screen.findByText('BHP added.')).toBeTruthy()
  expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/securities$/), {
    ticker: 'BHP',
    name: bhp.name,
    sector: bhp.sector,
    asset_class: bhp.asset_class,
  })
  expect(await screen.findByText('BHP Group')).toBeTruthy()
  expect(screen.getByText('Record trade').getAttribute('href')).toBe('/trades?record=BHP')
  expect(screen.getByText('Manage on watchlist').getAttribute('href')).toBe('/watchlist?ticker=BHP')
})

it('keeps rejected edits open, sending the revision and reason without changing identity', async () => {
  const { write } = show([bhp, fund])
  write.mockResolvedValueOnce(Response.json({ detail: 'Refresh the catalogue.' }, { status: 409 }))
  fireEvent.click(await screen.findByRole('button', { name: 'Edit BHP' }))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.queryByLabelText('ASX ticker')).toBeNull()
  fill('Security name', 'BHP Limited')
  fill('Reason for change', 'Name correction')
  fireEvent.click(dialog.getByText('Save changes'))
  expect(await dialog.findByText('Refresh the catalogue.')).toBeTruthy()
  expect(dialog.getByDisplayValue('BHP Limited')).toBeTruthy()
  expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/securities\/BHP\/edit$/), {
    name: 'BHP Limited',
    sector: 'Materials',
    asset_class: 'Equity',
    revision: 3,
    reason: 'Name correction',
  })
})

it('requires a reason, protects the benchmark and restores archived entries', async () => {
  const { load, write } = show([bhp, fund])
  const archive = await screen.findByRole('button', { name: 'Archive BHP' })
  expect(screen.queryByRole('button', { name: 'Archive VAS' })).toBeNull()
  fireEvent.click(archive)
  fill('Reason for change', '   ')
  fireEvent.click(screen.getByText('Archive security'))
  expect(write).not.toHaveBeenCalled()
  load.mockReturnValueOnce(
    Response.json([{ ...bhp, archived_at: '2026-02-03T02:00:00Z', revision: 4 }, fund]),
  )
  fill('Reason for change', 'Unused')
  fireEvent.click(screen.getByText('Archive security'))
  const restore = await screen.findByRole('button', { name: 'Restore BHP' })
  expect(screen.queryByRole('link', { name: 'BHP' })).toBeNull()
  expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/BHP\/archive$/), {
    revision: 3,
    reason: 'Unused',
  })
  fireEvent.click(restore)
  fill('Reason for change', 'Resume tracking')
  fireEvent.click(screen.getByText('Restore security'))
  expect(await screen.findByText('BHP restored.')).toBeTruthy()
  expect(await screen.findByRole('link', { name: 'BHP' })).toBeTruthy()
  expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/BHP\/restore$/), {
    revision: 4,
    reason: 'Resume tracking',
  })
})
