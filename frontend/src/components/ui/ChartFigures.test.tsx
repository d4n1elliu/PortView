// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import TimeSeriesChart from './TimeSeriesChart'

vi.mock('./Chart', () => ({ default: () => null }))

afterEach(cleanup)

it('shows the newest chart figures first and keeps missing values, zeroes and events distinct', async () => {
  const dates = Array.from({ length: 11 }, (_, i) => '2026-01-' + String(i + 1).padStart(2, '0'))
  const props = {
    label: 'Closing prices',
    dates,
    lines: [
      { name: 'Close', values: [12, 13, 14, 15, 16, 17, 18, 19, 20, 0, null], colour: 'blue' },
    ],
    markers: [
      { date: dates[9], value: 0, label: 'First event', colour: 'blue' },
      { date: dates[9], value: 0, label: 'Second event', colour: 'red' },
    ],
    formatValue: (n: number) => '$' + n.toFixed(2),
    formatAxisValue: String,
  }
  const { rerender } = render(<TimeSeriesChart {...props} />)
  expect(screen.queryByRole('table')).toBeNull()
  fireEvent.click(screen.getByText('View chart data'))
  const table = within(await screen.findByRole('table', { name: 'Closing prices' }))
  const rows = table.getAllByRole('row')
  expect(rows).toHaveLength(11)
  expect(within(rows[1]).getByText('11 Jan 2026')).toBeTruthy()
  expect(within(rows[1]).getByText('Unavailable')).toBeTruthy()
  expect(within(rows[2]).getByText('$0.00')).toBeTruthy()
  expect(within(rows[2]).getByText('First event · Second event')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('status').textContent).toBe('11–11 of 11')
  expect(table.getByRole('row', { name: '01 Jan 2026 $12.00' })).toBeTruthy()
  rerender(<TimeSeriesChart {...props} hasDataTable />)
  expect(screen.queryByText('View chart data')).toBeNull()
})
