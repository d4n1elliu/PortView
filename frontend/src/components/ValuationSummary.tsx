import { NO_VALUE, formatCurrency, formatPercent } from '../lib/format'
import { profitColour } from '../lib/profit'
import type { ProfitSummary, ValuationSummary as Summary } from '../lib/valuation'
import Profit from './Profit'
import StatTiles from './StatTiles'

interface ValuationSummaryProps {
  /** Null when there are open positions but none has a price. */
  summary: Summary | null
  profit: ProfitSummary
  currency: string
}

function ValuationSummary({ summary, profit, currency }: ValuationSummaryProps) {
  return (
    <StatTiles
      stats={[
        {
          label: 'Market value',
          value: summary ? formatCurrency(summary.marketValue, currency) : NO_VALUE,
        },
        {
          label: 'Unrealised P&L',
          value: summary ? <Profit amount={summary.unrealisedPnl} currency={currency} /> : NO_VALUE,
        },
        {
          label: 'Unrealised return',
          value:
            summary === null || summary.unrealisedReturn === null ? (
              NO_VALUE
            ) : (
              <span className={profitColour(summary.unrealisedPnl)}>
                {formatPercent(summary.unrealisedReturn)}
              </span>
            ),
        },
        {
          label: 'Realised P&L',
          value: <Profit amount={profit.realisedPnl} currency={currency} />,
        },
        {
          label: 'Total P&L',
          value: summary ? <Profit amount={profit.totalPnl} currency={currency} /> : NO_VALUE,
        },
      ]}
    />
  )
}

export default ValuationSummary
