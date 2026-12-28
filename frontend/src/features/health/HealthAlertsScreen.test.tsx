// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import HealthAlertsScreen from './HealthAlertsScreen'
import type { HistoryAlert } from './api'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const drawdown: HistoryAlert = {
  id: 7,
  opened_on: '2026-02-26',
  last_seen_on: '2026-03-02',
  resolved_on: null,
  awaiting_data: false,
  email_status: 'sent',
  details: {
    kind: 'drawdown',
    as_of: '2026-03-02',
    peak_date: '2026-02-20',
    decline_pct: '12.24',
    limit_pct: '10.00',
  },
}
const missing: HistoryAlert = {
  ...drawdown,
  id: 5,
  resolved_on: '2026-03-03',
  email_status: 'cancelled',
  details: { kind: 'missing_price', ticker: 'BHP', currency: 'AUD', price_date: null },
}

function page(items: HistoryAlert[], extra = {}) {
  return Response.json({
    available: true,
    checked_on: '2026-03-03',
    active: 1,
    total: items.length,
    offset: 0,
    limit: 10,
    items,
    ...extra,
  })
}
function show(response: Response) {
  const fetch = vi.fn<typeof window.fetch>().mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter>
      <HealthAlertsScreen />
    </MemoryRouter>,
  )
  return fetch
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

it('links active issues and separates unresolved data gaps from resolved history', async () => {
  const waiting: HistoryAlert = {
    ...drawdown,
    id: 6,
    awaiting_data: true,
    email_status: 'off',
    details: {
      kind: 'concentration',
      currency: 'AUD',
      ticker: 'BHP',
      limit_pct: '25',
      weight_pct: '50',
    },
  }
  show(page([drawdown, waiting, missing], { active: 2 }))
  await screen.findByText('Last checked 03 Mar 2026')
  expect(screen.getByText('Drawdown reached the 10% limit')).toBeTruthy()
  expect(screen.getByText(/12.24% below/)).toBeTruthy()
  expect(screen.getByText('Active · Warning')).toBeTruthy()
  expect(screen.getByText('Email sent')).toBeTruthy()
  expect(screen.getByText('Awaiting data')).toBeTruthy()
  expect(screen.getByText(/stays active/)).toBeTruthy()
  expect(screen.getByText('Resolved 03 Mar 2026')).toBeTruthy()
  expect(screen.getByText('Email cancelled')).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Check prices' })).toBeNull()
  expect(screen.getByRole('link', { name: 'View drawdown' }).getAttribute('href')).toBe(
    '/dashboard#drawdown',
  )
  expect(screen.getByRole('link', { name: 'Email preferences' }).getAttribute('href')).toBe(
    '/account#health-alerts',
  )
})

it('filters on the server and returns to page one when changing status', async () => {
  const fetch = show(page([drawdown], { total: 11 }))
  await screen.findByText('1–1 of 11')
  expect(fetch.mock.calls[0][0]).toMatch(/\/portfolio\/health\/alerts\?limit=10&offset=0$/)
  fetch.mockResolvedValueOnce(page([missing], { offset: 10, total: 11 }))
  click('Next')
  await screen.findByText('11–11 of 11')
  expect(fetch.mock.calls[1][0]).toMatch(/offset=10$/)
  fetch.mockResolvedValueOnce(page([{ ...drawdown, email_status: 'pending' }]))
  click('Active (1)')
  await screen.findByText('Email pending')
  expect(fetch.mock.calls[2][0]).toMatch(/offset=0&status=active$/)
  fetch.mockResolvedValueOnce(page([]))
  click('Resolved')
  await screen.findByText('No resolved health alerts yet.')
  expect(fetch.mock.calls[3][0]).toMatch(/offset=0&status=resolved$/)
  fetch.mockResolvedValueOnce(page([missing]))
  click('Refresh')
  await screen.findByText('Resolved 03 Mar 2026')
  expect(fetch.mock.calls[4][0]).toMatch(/offset=0&status=resolved$/)
})

it('combines issue type with status and clears both without changing the alert', async () => {
  const fetch = show(page([drawdown, missing]))
  const select = await screen.findByRole('combobox', { name: 'Issue type' })
  await screen.findByText('Email sent')
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(1)
  fetch.mockResolvedValueOnce(page([missing], { active: 0 }))
  fireEvent.change(select, { target: { value: 'missing_price' } })
  await screen.findByText('1 alert')
  expect(fetch.mock.calls[1][0]).toMatch(/offset=0&kind=missing_price$/)
  fetch.mockResolvedValueOnce(page([], { active: 0 }))
  click('Active (0)')
  await screen.findByText('No health alerts match these filters.')
  expect(fetch.mock.calls[2][0]).toMatch(/offset=0&status=active&kind=missing_price$/)
  fetch.mockResolvedValueOnce(page([drawdown, missing]))
  click('Clear filters')
  await screen.findByText('Email sent')
  expect(fetch.mock.calls[3][0]).toBe(fetch.mock.calls[0][0])
  expect(select).toHaveProperty('value', '')
  expect(screen.getByText('Resolved 03 Mar 2026')).toBeTruthy()
})

it('distinguishes the first scheduled check from an outage or an empty result', async () => {
  const fetch = show(page([], { checked_on: null, active: 0 }))
  await screen.findByText(/first check will run/)
  fetch.mockRejectedValueOnce(new Error())
  click('Refresh')
  await screen.findByText(/Could not reach/)
  expect(screen.queryByText(/No health alerts/)).toBeNull()
  fetch.mockResolvedValueOnce(page([], { active: 0 }))
  click('Try again')
  await screen.findByText('No health alerts recorded yet.')
})

it('keeps shared accounts out of personal history and preferences', async () => {
  show(page([], { available: false, checked_on: null, active: 0 }))
  await screen.findByText(/history is unavailable/)
  expect(screen.queryByRole('group', { name: 'Filter health alerts' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Email preferences' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Back to dashboard' })).toBeTruthy()
})
