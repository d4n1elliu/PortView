// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import type { ReportDelivery, ReportPreview, ReportSection } from '../api/reports'
import { AuthContext } from '../lib/auth'
import { REPORT_SETTINGS, ROUTES } from '../routes'
import ReportsPage from './ReportsPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const aud: ReportSection = {
  currency: 'AUD',
  opening: '300.00',
  closing: '312.00',
  cash: '102.00',
  holdings: '210.00',
  deposits: '0.00',
  withdrawals: '0.00',
  income: '2.00',
  pnl: '12.00',
  warnings: [],
  highlights: ['Best by P&L BHP 32.00 · Worst by P&L ABC -20.00'],
  performance: [
    'Money-weighted return +4.00% including cash',
    'Time-weighted total return +6.00% · VAS +5.00%',
  ],
  allocation: ['No allocation limits breached.'],
}

const weekly: ReportPreview = {
  frequency: 'weekly',
  date_from: '2026-03-16',
  date_to: '2026-03-22',
  latest_end: '2026-03-22',
  sections: [aud],
}
const monthly: ReportPreview = {
  frequency: 'monthly',
  date_from: '2026-03-01',
  date_to: '2026-03-31',
  latest_end: '2026-03-31',
  sections: [aud],
}

function show(fetch: ReturnType<typeof vi.fn>, query = '') {
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={[ROUTES.reports + query]}>
      <AuthContext
        value={{
          state: { status: 'signedOut' },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <ReportsPage />
      </AuthContext>
    </MemoryRouter>,
  )
}

it('prints the loaded report with separate currency sections and unavailable values', async () => {
  const print = vi.fn()
  vi.stubGlobal('print', print)
  const usd: ReportSection = {
    ...aud,
    currency: 'USD',
    closing: null,
    holdings: null,
    pnl: null,
    warnings: ['Stale or missing prices for XYZ.'],
    performance: [],
    highlights: [],
    allocation: ['Allocation checks need current prices.'],
  }
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ ...weekly, sections: [aud, usd] }))
  show(fetch)
  expect(await screen.findByText('AUD portfolio')).toBeTruthy()
  expect(screen.getByText('USD portfolio')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'View USD statement' }).getAttribute('href')).toBe(
    '/statement?date_from=2026-03-16&date_to=2026-03-22&currency=USD',
  )
  expect(screen.getByText('Holdings 67.3%')).toBeTruthy()
  expect(screen.getByText('Cash 32.7%')).toBeTruthy()
  expect(screen.queryByText(/NaN|Infinity/)).toBeNull()
  expect(screen.getByText('$312.00')).toBeTruthy()
  expect(screen.getByText('+$12.00')).toBeTruthy()
  for (const line of aud.performance) expect(screen.getByText(line)).toBeTruthy()
  expect(screen.getByText(aud.highlights[0])).toBeTruthy()
  expect(screen.getByText(usd.warnings[0])).toBeTruthy()
  expect(screen.getAllByText('Unavailable')).toHaveLength(3)
  fireEvent.click(screen.getByRole('button', { name: 'Print / Save PDF' }))
  expect(print).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][0]).toMatch(/\/portfolio\/reports\/preview\?frequency=weekly$/)
  expect(fetch.mock.calls[0][1].credentials).toBe('include')
})

it('navigates completed periods without offering to print a stale or empty report', async () => {
  let resolve!: (response: Response) => void
  const pending = new Promise<Response>((finish) => {
    resolve = finish
  })
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(weekly))
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(Response.json(weekly))
    .mockResolvedValueOnce(Response.json(monthly))
    .mockResolvedValueOnce(
      Response.json({ ...monthly, date_from: '2026-02-01', date_to: '2026-02-28' }),
    )
  show(fetch)
  expect((await screen.findByRole('button', { name: 'Next week' })).hasAttribute('disabled')).toBe(
    true,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
  await waitFor(() => expect(fetch.mock.calls[1][0]).toMatch(/frequency=weekly&on=2026-03-15$/))
  expect(screen.queryByText('Print / Save PDF')).toBeNull()
  resolve(
    Response.json({ ...weekly, date_from: '2026-03-09', date_to: '2026-03-15', sections: [] }),
  )
  expect(await screen.findByText(/No portfolio activity/)).toBeTruthy()
  expect(screen.queryByText('Print / Save PDF')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
  expect(await screen.findByText('AUD portfolio')).toBeTruthy()
  expect(fetch.mock.calls[2][0]).toMatch(/on=2026-03-16$/)
  fireEvent.click(screen.getByRole('link', { name: 'Monthly' }))
  const input = await screen.findByLabelText('Month containing')
  expect(input.getAttribute('max')).toBe('2026-03-31')
  fireEvent.change(input, { target: { value: '2026-02-13' } })
  fireEvent.click(screen.getByRole('button', { name: 'Go' }))
  expect(await screen.findByText(/01 Feb 2026 – 28 Feb 2026/)).toBeTruthy()
  expect(fetch.mock.calls[4][0]).toMatch(/frequency=monthly&on=2026-02-13$/)
})

it('recovers from an invalid period link by opening the latest completed report', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ detail: 'Choose a completed period.' }, { status: 422 }))
    .mockResolvedValueOnce(Response.json(monthly))
  show(fetch, '?frequency=monthly&on=2099-01-01')
  expect((await screen.findByRole('alert')).textContent).toBe('Choose a completed period.')
  fireEvent.click(screen.getByRole('link', { name: 'View latest report' }))
  expect(await screen.findByText('AUD portfolio')).toBeTruthy()
  expect(fetch.mock.calls[1][0]).toMatch(/preview\?frequency=monthly$/)
})

const sent: ReportDelivery = {
  frequency: 'monthly',
  date_from: '2026-03-01',
  date_to: '2026-03-31',
  status: 'sent',
  attempts: 1,
  updated_at: '2026-03-31T21:00:00Z',
  next_retry_at: null,
}

function history(items: ReportDelivery[], offset = 0, total = items.length) {
  return Response.json({ items, offset, total, limit: 10, timezone: 'Australia/Sydney' })
}

it('shows retry status in market time and opens the original period using current data', async () => {
  const retry: ReportDelivery = {
    ...sent,
    frequency: 'weekly',
    date_from: '2026-03-23',
    date_to: '2026-03-29',
    status: 'retrying',
    next_retry_at: '2026-03-29T21:05:00Z',
  }
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(history([sent, retry]))
    .mockResolvedValueOnce(Response.json(monthly))
  show(fetch, '?view=history')
  expect(await screen.findByText('Retry scheduled')).toBeTruthy()
  expect(screen.getByText('Sent')).toBeTruthy()
  expect(screen.getByText(/30 Mar 2026.*8:05/)).toBeTruthy()
  expect(screen.getByText(/1 Apr 2026.*8:00/)).toBeTruthy()
  expect(screen.queryByText('Print / Save PDF')).toBeNull()
  fireEvent.click(screen.getByRole('link', { name: /View period for monthly report/ }))
  expect(await screen.findByText(/This preview uses current records/)).toBeTruthy()
  expect(fetch.mock.calls[1][0]).toMatch(/preview\?frequency=monthly&on=2026-03-31$/)
})

it('retries failed history requests and pages through earlier outcomes', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ detail: 'Offline' }, { status: 503 }))
    .mockResolvedValueOnce(history([{ ...sent, status: 'failed', attempts: 3 }], 0, 11))
    .mockResolvedValueOnce(history([{ ...sent, status: 'empty', attempts: 0 }], 10, 11))
    .mockResolvedValueOnce(history([]))
  show(fetch, '?view=history')
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('3 send attempts')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Skipped · No activity')).toBeTruthy()
  expect(fetch.mock.calls[2][0]).toMatch(/reports\/history\?limit=10&offset=10$/)
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
  expect(await screen.findByText(/No deliveries recorded/)).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Report schedules' }).getAttribute('href')).toBe(
    REPORT_SETTINGS,
  )
})
