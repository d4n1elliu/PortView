// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { User } from '../../api/types'
import GlobalSearch from './GlobalSearch'

const user: User = {
  name: 'Test user',
  email: 'viewer@example.org',
  role: 'analyst',
  permissions: [],
  ai_enabled: false,
}
const bhp = {
  id: 1,
  ticker: 'BHP',
  name: 'BHP Group',
  sector: 'Materials',
  asset_class: 'Equity',
  currency: 'AUD',
}

function Page() {
  const { pathname, search, hash } = useLocation()
  return (
    <>
      <GlobalSearch user={user} />
      <p data-testid="path">{pathname + search + hash}</p>
      <input aria-label="Local filter" />
    </>
  )
}

function show(
  fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json([bhp])),
  views = vi.fn(async () => Response.json({ can_manage: true, limit: 20, items: [] })),
) {
  vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
    url.endsWith('/saved-views') ? views() : fetch(url, init),
  )
  render(
    <MemoryRouter initialEntries={['/holdings']}>
      <Page />
    </MemoryRouter>,
  )
  return fetch
}

async function open() {
  fireEvent.click(screen.getByRole('button', { name: /^Search PortView (Ctrl|⌘) K$/ }))
  return screen.findByRole<HTMLInputElement>('combobox')
}

beforeEach(() => {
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

it('loads the catalogue only on open, searches locally and resets when dismissed', async () => {
  const request = show()
  expect(request).not.toHaveBeenCalled()
  const field = await open()
  expect(field).toBe(document.activeElement)
  await screen.findByText('Quick links')
  for (const value of ['b', 'bh', 'bhp.ax']) fireEvent.change(field, { target: { value } })
  await screen.findByRole('option', { name: /BHP · BHP Group/ })
  expect(screen.queryByText('Record BHP trade')).toBeNull()
  expect(request).toHaveBeenCalledOnce()
  const [url, init] = request.mock.calls[0]
  expect(url).toMatch(/\/securities$/)
  expect(init.method).toBeUndefined()
  fireEvent.click(screen.getByRole('button', { name: 'Close search' }))
  expect(init.signal?.aborted).toBe(true)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect((await open()).value).toBe('')
  expect(request).toHaveBeenCalledTimes(2)
})

it('keeps focus on the combobox, wraps the selection and opens the highlighted destination', async () => {
  show()
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
  const field = await screen.findByRole('combobox')
  const selected = () => screen.getByRole('option', { selected: true })
  const rows = screen.getAllByRole('option')
  expect(field.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id)
  expect(selected()).toBe(rows[0])
  fireEvent.keyDown(field, { key: 'ArrowUp' })
  expect(selected()).toBe(rows.at(-1))
  fireEvent.keyDown(field, { key: 'ArrowDown' })
  fireEvent.keyDown(field, { key: 'ArrowDown' })
  expect(selected()).toBe(rows[1])
  expect(field.getAttribute('aria-activedescendant')).toBe(selected().id)
  expect(field).toBe(document.activeElement)
  fireEvent.keyDown(field, { key: 'Enter', isComposing: true })
  expect(screen.getByRole('dialog')).toBeTruthy()
  fireEvent.keyDown(field, { key: 'Enter' })
  await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/reports'))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('clears an empty result and never treats a search term as a link', async () => {
  show()
  const field = await open()
  fireEvent.change(field, { target: { value: 'https://example.org' } })
  await screen.findByText('No matches found')
  expect(field.getAttribute('aria-activedescendant')).toBeNull()
  expect(field.getAttribute('aria-expanded')).toBe('false')
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(screen.getByTestId('path').textContent).toBe('/holdings')
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
  expect(field.value).toBe('')
  expect(field).toBe(document.activeElement)
  expect(screen.getByText('Quick links')).toBeTruthy()
  fireEvent.click(screen.getByRole('dialog'))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('keeps pages searchable on a failed catalogue request and retries with the current query', async () => {
  const request = show(
    vi
      .fn(async () => Response.json([bhp]))
      .mockResolvedValueOnce(new Response(null, { status: 503 })),
  )
  const field = await open()
  await screen.findByRole('alert')
  fireEvent.change(field, { target: { value: 'inbox' } })
  expect(screen.getByRole('option', { name: /Notifications/ })).toBeTruthy()
  fireEvent.change(field, { target: { value: 'materials' } })
  expect(screen.getByText('No matches in available results')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  fireEvent.click(await screen.findByRole('option', { name: /BHP/ }))
  await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/securities/BHP'))
  expect(request).toHaveBeenCalledTimes(2)
})

it('retries only the failed saved views request without losing the query', async () => {
  const id = '793fa1cf-2db1-4b78-b98a-f56b4dcc0138'
  const views = vi
    .fn(async () =>
      Response.json({ items: [{ id, name: 'My miners', settings: { page: 'holdings' } }] }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
  const catalogue = show(undefined, views)
  expect(views).not.toHaveBeenCalled()
  const field = await open()
  expect((await screen.findByRole('alert')).textContent).toMatch(/Saved views couldn’t load/)
  fireEvent.change(field, { target: { value: 'bhp' } })
  expect(await screen.findByRole('option', { name: /BHP Group/ })).toBeTruthy()
  fireEvent.change(field, { target: { value: 'miners' } })
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  fireEvent.click(await screen.findByRole('option', { name: /My miners/ }))
  await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/holdings?view=' + id))
  expect(catalogue).toHaveBeenCalledOnce()
  expect(views).toHaveBeenCalledTimes(2)
})

it('respects editors, other dialogs, modifiers and handled shortcuts', async () => {
  const request = show()
  const shortcut = { key: 'k', metaKey: true }
  fireEvent.keyDown(screen.getByLabelText('Local filter'), shortcut)
  for (const extra of [
    { shiftKey: true },
    { altKey: true },
    { ctrlKey: true },
    { isComposing: true },
    { repeat: true },
    { key: 'x' },
  ]) {
    fireEvent.keyDown(document, { ...shortcut, ...extra })
  }
  const handled = new KeyboardEvent('keydown', { ...shortcut, cancelable: true })
  handled.preventDefault()
  fireEvent(document, handled)
  const modal = document.createElement('dialog')
  document.body.append(modal)
  modal.showModal()
  fireEvent.keyDown(modal, shortcut)
  modal.remove()
  expect(request).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(document, shortcut)
  const field = await screen.findByRole('combobox')
  expect(field).toBe(document.activeElement)
})
