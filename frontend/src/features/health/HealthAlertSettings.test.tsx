// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import type { HealthPreferences } from '../../api/health'
import HealthAlertSettings from './HealthAlertSettings'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const initial: HealthPreferences = {
  can_manage: true,
  email_available: true,
  email_kinds: [],
  drawdown_limit_pct: '10.00',
}

function setup(settings = initial) {
  const fetch = vi.fn<typeof window.fetch>().mockResolvedValueOnce(Response.json(settings))
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter>
      <HealthAlertSettings email="alex@example.org" />
    </MemoryRouter>,
  )
  return fetch
}

function save() {
  return screen.getByRole('button', { name: 'Save alert settings' })
}

it('requires an explicit choice, saves only changed settings and waits for confirmation', async () => {
  const fetch = setup()
  const drawdown = await screen.findByRole('checkbox', { name: 'Drawdown' })
  expect(screen.getAllByRole('checkbox')).toHaveLength(7)
  expect(screen.queryAllByRole('checkbox', { checked: true })).toHaveLength(0)
  expect(screen.getByText(/alex@example.org/)).toBeTruthy()
  expect(save()).toHaveProperty('disabled', true)
  fireEvent.click(drawdown)
  fireEvent.click(screen.getByRole('checkbox', { name: 'Cash shortfalls' }))
  expect(fetch).toHaveBeenCalledOnce()
  let complete!: (response: Response) => void
  fetch.mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve
    }),
  )
  fireEvent.click(save())
  expect(fetch).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/portfolio\/health\/preferences$/),
    expect.objectContaining({
      method: 'PATCH',
      credentials: 'include',
      body: JSON.stringify({ email_kinds: ['drawdown', 'cash_shortfall'] }),
    }),
  )
  expect(screen.getByRole('button', { name: 'Saving…' })).toHaveProperty('disabled', true)
  expect(screen.queryByText(/settings saved/)).toBeNull()
  complete(
    Response.json({
      ...initial,
      email_kinds: ['drawdown', 'cash_shortfall'],
      drawdown_limit_pct: '8.50',
    }),
  )
  await screen.findByText('Health alert settings saved.')
  expect(screen.getByLabelText('Drawdown limit (%)')).toHaveProperty('value', '8.5')
  expect(save()).toHaveProperty('disabled', true)
})

it('can clear all selections even when email is unavailable', async () => {
  const fetch = setup({ ...initial, email_available: false, email_kinds: ['stale_price'] })
  const enabled = await screen.findByRole('checkbox', { name: 'Stale prices' })
  expect(enabled).toHaveProperty('checked', true)
  expect(screen.getByText(/Email delivery is paused/)).toBeTruthy()
  expect(screen.getByRole('checkbox', { name: 'Oversold positions' })).toHaveProperty(
    'disabled',
    true,
  )
  fireEvent.click(enabled)
  fetch.mockResolvedValueOnce(Response.json({ ...initial, email_available: false }))
  fireEvent.click(save())
  await screen.findByText('Health alert settings saved.')
  expect(fetch.mock.calls[1][1]?.body).toBe(JSON.stringify({ email_kinds: [] }))
  expect(enabled).toHaveProperty('disabled', true)
})

it('retains choices for retry and validates the drawdown limit before saving both', async () => {
  const fetch = setup()
  const limit = await screen.findByLabelText('Drawdown limit (%)')
  const drift = screen.getByRole('checkbox', { name: 'Allocation drift' })
  fireEvent.click(drift)
  fireEvent.change(limit, { target: { value: '2.999' } })
  expect(save()).toHaveProperty('disabled', true)
  fireEvent.change(limit, { target: { value: '2.99' } })
  fetch.mockRejectedValueOnce(new Error())
  fireEvent.click(save())
  expect((await screen.findByRole('alert')).textContent).toMatch(/Could not reach/)
  expect(drift).toHaveProperty('checked', true)
  expect(limit).toHaveProperty('value', '2.99')
  fetch.mockResolvedValueOnce(
    Response.json({ ...initial, drawdown_limit_pct: '2.99', email_kinds: ['drift'] }),
  )
  fireEvent.click(save())
  await screen.findByText('Health alert settings saved.')
  expect(fetch.mock.calls[2][1]?.body).toBe(
    JSON.stringify({ drawdown_limit_pct: '2.99', email_kinds: ['drift'] }),
  )
  expect(screen.queryByRole('alert')).toBeNull()
})

it('hides personal preferences for shared accounts', async () => {
  const fetch = setup({ ...initial, can_manage: false, email_available: false })
  await waitFor(() => expect(screen.queryByText(/Loading health alert settings/)).toBeNull())
  expect(screen.queryByRole('heading', { name: 'Portfolio health alerts' })).toBeNull()
  expect(fetch).toHaveBeenCalledOnce()
})
