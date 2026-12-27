// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import { makeHolding, makeUnpricedHolding } from '../testing/holdings'
import HoldingsTable from './HoldingsTable'

afterEach(cleanup)

it('applies a saved numeric sort to current values and keeps unpriced holdings last', () => {
  const holdings = [
    makeUnpricedHolding({ ticker: 'VAS' }),
    makeHolding({ ticker: 'CBA', market_value: '9.00' }),
    makeHolding({ ticker: 'BHP', market_value: '100.00' }),
  ]
  const onSort = vi.fn()
  function table(rows: typeof holdings) {
    return (
      <MemoryRouter>
        <HoldingsTable
          holdings={rows}
          sort={{ key: 'market_value', direction: 'descending' }}
          onSort={onSort}
        />
      </MemoryRouter>
    )
  }
  const tickers = () => screen.getAllByRole('link').map((link) => link.textContent)
  const { rerender } = render(table(holdings))
  expect(tickers()).toEqual(['BHP', 'CBA', 'VAS'])
  expect(holdings.map((row) => row.ticker)).toEqual(['VAS', 'CBA', 'BHP'])
  rerender(
    table([holdings[0], makeHolding({ ticker: 'CBA', market_value: '200.00' }), holdings[2]]),
  )
  expect(tickers()).toEqual(['CBA', 'BHP', 'VAS'])
  fireEvent.click(screen.getByRole('button', { name: /Avg cost/ }))
  expect(onSort).toHaveBeenCalledWith('average_cost')
})

it('orders signed day changes numerically, dates the comparison and leaves missing values last', () => {
  const close = { previous_price_date: '2026-11-12' }
  const holdings = [
    makeUnpricedHolding({ ticker: 'VAS' }),
    makeHolding({ ...close, ticker: 'BHP', day_change: '-0.019000' }),
    makeHolding({ ...close, ticker: 'CBA', day_change: '0.000300' }),
    makeHolding({ ...close, ticker: 'WOW', day_change: '0.000000' }),
  ]
  render(
    <MemoryRouter>
      <HoldingsTable
        holdings={holdings}
        sort={{ key: 'day_change', direction: 'descending' }}
        onSort={vi.fn()}
      />
    </MemoryRouter>,
  )
  expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual([
    'CBA',
    'WOW',
    'BHP',
    'VAS',
  ])
  expect(screen.getByText('+0.03%').textContent).toContain('12 Nov 2026 to 13 Nov 2026')
  expect(screen.getByText('0.00%')).toBeTruthy()
  expect(screen.getByText('-1.90%')).toBeTruthy()
  const index = screen
    .getAllByRole('columnheader')
    .indexOf(screen.getByRole('columnheader', { name: 'Day change' }))
  expect(
    within(screen.getByRole('row', { name: /VAS/ })).getAllByRole('cell')[index].textContent,
  ).toBe('—')
})

it('keeps the original portfolio weight when only one position is shown', () => {
  const holdings = [makeHolding({ weight: '0.250000' })]
  render(
    <MemoryRouter>
      <HoldingsTable holdings={holdings} sort={null} onSort={vi.fn()} />
    </MemoryRouter>,
  )
  const weight = screen.getByText('25.0%')
  expect(weight.querySelector<HTMLElement>('[aria-hidden] > div')?.style.width).toBe('25%')
})
