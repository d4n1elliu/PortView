import type { ReactNode } from 'react'

import type { Holding } from '../api/types'
import { NO_VALUE, formatCurrency } from '../lib/format'
import { allPositionsClosed, summariseHoldings } from '../lib/holdings'
import { summariseValuation, valuedHoldings } from '../lib/valuation'
import Profit from './Profit'
import StatTiles from './StatTiles'

function HoldingsSummary({ holdings }: { holdings: Holding[] }) {
  const summary = summariseHoldings(holdings)
  const priced = valuedHoldings(holdings)
  const valuation = summariseValuation(priced)
  // Null when the holdings mix currencies, so no total can be shown.
  const currency = summary.currency
  // Closed positions have zero market value even without a price.
  const valuationCurrency = priced.length > 0 || allPositionsClosed(holdings) ? currency : null

  return (
    <StatTiles
      stats={[
        { label: 'Positions', value: summary.positions },
        {
          label: 'Total cost basis',
          value: totalOrDash(currency, (currency) => formatCurrency(summary.costBasis, currency)),
        },
        {
          label: 'Market value',
          value: totalOrDash(valuationCurrency, (currency) =>
            formatCurrency(valuation.marketValue, currency),
          ),
        },
        {
          label: 'Unrealised P&L',
          value: totalOrDash(valuationCurrency, (currency) => (
            <Profit amount={valuation.unrealisedPnl} currency={currency} />
          )),
        },
        {
          label: 'Realised P&L',
          value: totalOrDash(currency, (currency) => (
            <Profit amount={summary.realisedPnl} currency={currency} />
          )),
        },
      ]}
    />
  )
}

function totalOrDash(currency: string | null, show: (currency: string) => ReactNode): ReactNode {
  return currency === null ? NO_VALUE : show(currency)
}

export default HoldingsSummary
