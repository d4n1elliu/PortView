import { NO_VALUE, formatCurrency, formatPercent } from '../lib/format'
import { profitColour } from '../lib/profit'
import type { ProfitSummary, ValuationSummary as Summary } from '../lib/valuation'
import Profit from './Profit'
import StatTiles from './ui/StatTiles'

interface ValuationSummaryProps {
  /** Null when there are open positions but none has a price. */
  summary: Summary | null
  profit: ProfitSummary
  currency: string
}

function ValuationSummary({ summary, profit, currency }: ValuationSummaryProps) {
  const suffix = summary && profit.totalPnl === null ? ' (partial)' : ''
  return (
    <StatTiles
      compact
      stats={[
        {
          label: 'Total P&L',
          value:
            profit.totalPnl === null ? (
              NO_VALUE
            ) : (
              <Profit amount={profit.totalPnl} currency={currency} />
            ),
        },
        {
          label: `Market value${suffix}`,
          value: summary ? formatCurrency(summary.marketValue, currency) : NO_VALUE,
        },
        {
          label: `Unrealised P&L${suffix}`,
          value: summary ? <Profit amount={summary.unrealisedPnl} currency={currency} /> : NO_VALUE,
        },
        {
          label: `Unrealised return${suffix}`,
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
          label: 'Cash income',
          value: formatCurrency(profit.cashIncome, currency),
        },
      ]}
    />
  )
}

export default ValuationSummary
