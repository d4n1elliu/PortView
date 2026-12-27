// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
