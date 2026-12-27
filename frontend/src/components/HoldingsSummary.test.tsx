// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { makeHolding, makeUnpricedHolding } from '../testing/holdings'
import HoldingsSummary from './HoldingsSummary'

afterEach(cleanup)

it('separates currencies and only marks the affected currency as partial', () => {
  const positions = [
    makeHolding({ ticker: 'BHP' }),
    makeUnpricedHolding({ ticker: 'VAS' }),
    makeHolding({
      ticker: 'IBM',
      currency: 'USD',
      market_value: '980.00',
      cost_basis: '1000.00',
      unrealised_pnl: '-20.00',
    }),
  ]
  render(<HoldingsSummary holdings={positions} />)
  const aud = within(screen.getByRole('region', { name: 'AUD holdings summary' }))
  const usd = within(screen.getByRole('region', { name: 'USD holdings summary' }))
  expect(aud.getByText('Market value (partial)').nextElementSibling?.textContent).toBe('$4,500.00')
  expect(aud.queryByText(/on cost/)).toBeNull()
  expect(usd.getByText('Market value').nextElementSibling?.textContent).toMatch(/USD\s*980.00/)
  expect(usd.getByText('-2.0% on cost')).toBeTruthy()
})

it('distinguishes a sold position from an open one waiting for a price', () => {
  const { rerender } = render(<HoldingsSummary holdings={[makeUnpricedHolding()]} />)
  const marketValue = () => screen.getByText('Market value').nextElementSibling?.textContent
  expect(marketValue()).toBe('—')
  rerender(
    <HoldingsSummary
      holdings={[makeUnpricedHolding({ quantity: '0', cost_basis: '0.00', realised_pnl: '40.00' })]}
    />,
  )
  expect(marketValue()).toBe('$0.00')
  expect(screen.getByText('+$40.00')).toBeTruthy()
})
