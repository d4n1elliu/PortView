// @vitest-environment jsdom

import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import { AuthContext } from '../lib/auth'
import type { User } from '../api/types'
import CorporateActions from './CorporateActions'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const input = {
  ticker: 'BHP',
  effective_date: '2026-02-03',
  new_units: 2,
  old_units: 1,
  legacy_adjusted_from: '2026-02-02',
}
const split = {
  ...input,
  id: 8,
  recorded_by: 'Operations',
  created_at: '2026-02-04T01:00:00Z',
  reversed_at: null,
}
const preview = {
  units_before: '100',
  units_after: '200',
  average_cost_before: '40',
  average_cost_after: '20',
  cost_basis: '4000',
  currency: 'AUD',
  legacy_prices: 4,
  review: 'checked',
}

function renderActions(operations = true) {
  const user: User = {
    name: 'Test',
    email: 'user@example.com',
    role: operations ? 'operations' : 'analyst',
    permissions: operations ? ['import_trades'] : [],
    ai_enabled: false,
  }
  const changed = vi.fn()
  const post = vi.fn(async (url: string, body: unknown) => {
    if (url.endsWith('/preview')) return Response.json(preview)
    if (url.endsWith('/reverse')) return new Response(null, { status: 204 })
    return Response.json(body, { status: 201 })
  })
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'POST') return post(url, JSON.parse(String(init.body)))
    return Response.json({ items: [split], total: 1, limit: 5, offset: 0 })
  })
  vi.stubGlobal('fetch', fetch)
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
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
        <CorporateActions ticker="BHP" onChanged={changed} />
      </AuthContext>
    </MemoryRouter>,
  )
  return { post, changed, fetch }
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

it('shows only the selected security history to an analyst', async () => {
  const { fetch } = renderActions(false)
  expect(await screen.findByText('2-for-1 split')).toBeTruthy()
  expect(fetch.mock.calls[0][0]).toContain('ticker=BHP')
  expect(screen.queryByText('Record split')).toBeNull()
  expect(screen.queryByText('Reverse')).toBeNull()
})

it('previews mixed prices and only sends a reviewed split after confirmation', async () => {
  const { post, changed } = renderActions()
  fireEvent.click(await screen.findByText('Record split'))
  fill('Effective date', input.effective_date)
  fill('New units', '2')
  fill('Old units', '1')
  fill('Earlier closes without adjustment data', 'mixed')
  fill('First adjusted close', input.legacy_adjusted_from)
  fireEvent.click(screen.getByText('Preview split'))
  expect(await screen.findByText('$20.00')).toBeTruthy()
  expect(screen.getByText('200')).toBeTruthy()
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/corporate-actions\/preview$/), input)
  const checkbox = await screen.findByRole('checkbox', { name: /I checked/ })
  fireEvent.click(screen.getByText('Confirm split'))
  expect(post).toHaveBeenCalledTimes(1)
  expect(changed).not.toHaveBeenCalled()
  fireEvent.click(checkbox)
  fireEvent.click(screen.getByText('Confirm split'))
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1))
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/corporate-actions$/), {
    ...input,
    review: preview.review,
  })
})

it('retains the form on a rejected preview', async () => {
  const { post, changed } = renderActions()
  post.mockResolvedValueOnce(Response.json({ detail: 'Split already recorded.' }, { status: 409 }))
  fireEvent.click(await screen.findByText('Record split'))
  fill('Effective date', input.effective_date)
  fill('New units', '1')
  fill('Old units', '4')
  fireEvent.click(screen.getByText('Preview split'))
  expect((await screen.findByRole('alert')).textContent).toContain('Split already recorded.')
  expect(screen.getByDisplayValue('4')).toBeTruthy()
  expect(changed).not.toHaveBeenCalled()
})

it('requires a reason to reverse a split and reloads history', async () => {
  const { post, changed, fetch } = renderActions()
  fireEvent.click(await screen.findByText('Reverse'))
  fill('Reason for change', '  ')
  fireEvent.click(screen.getByText('Reverse split'))
  expect(await screen.findByText('Enter a reason for this change.')).toBeTruthy()
  expect(post).not.toHaveBeenCalled()
  fill('Reason for change', 'Wrong date')
  fireEvent.click(screen.getByText('Reverse split'))
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1))
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/corporate-actions\/8\/reverse$/), {
    reason: 'Wrong date',
  })
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
})
