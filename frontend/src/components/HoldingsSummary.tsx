import type { ReactNode } from 'react'

import type { Holding } from '../api/types'
import { NO_VALUE, formatCurrency } from '../lib/format'
import { allPositionsClosed, summariseHoldings, sumMoney } from '../lib/holdings'
import { summariseValuation } from '../lib/valuation'
import type { PriceCoverage } from '../lib/valuation'
import Profit from './Profit'
import StatTiles from './ui/StatTiles'

function HoldingsSummary({ holdings, coverage }: { holdings: Holding[]; coverage: PriceCoverage }) {
  const summary = summariseHoldings(holdings)
  const { priced, partial } = coverage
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
          label: partial ? 'Market value (partial)' : 'Market value',
          value: totalOrDash(valuationCurrency, (currency) =>
            formatCurrency(valuation.marketValue, currency),
          ),
        },
        {
          label: partial ? 'Unrealised P&L (partial)' : 'Unrealised P&L',
          value: totalOrDash(valuationCurrency, (currency) => (
            <Profit amount={valuation.unrealisedPnl} currency={currency} />
          )),
        },
        {
          label: 'Cash income',
          value: totalOrDash(currency, (c) =>
            formatCurrency(sumMoney(holdings.map((h) => h.cash_income)), c),
          ),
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
