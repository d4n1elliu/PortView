import { NO_VALUE, formatCurrency, formatPercent, formatProfit } from '../lib/format'
import { profitColour } from '../lib/profit'
import type { ProfitSummary, ValuationSummary as Summary } from '../lib/valuation'
import StatTiles from './ui/StatTiles'

interface ValuationSummaryProps {
  /** Null when there are open positions but none has a price. */
  summary: Summary | null
  profit: ProfitSummary
  currency: string
}

function ValuationSummary({ summary, profit, currency }: ValuationSummaryProps) {
  const suffix = summary && profit.totalPnl === null ? ' (partial)' : ''
  function gain(label: string, amount: number | null) {
    return {
      label,
      value: amount === null ? NO_VALUE : formatProfit(amount, currency),
      colour: profitColour(amount ?? 0),
    }
  }

  return (
    <StatTiles
      stats={[
        gain('Total P&L', profit.totalPnl),
        {
          label: `Market value${suffix}`,
          value: summary ? formatCurrency(summary.marketValue, currency) : NO_VALUE,
        },
        gain(`Unrealised P&L${suffix}`, summary?.unrealisedPnl ?? null),
        {
          label: `Unrealised return${suffix}`,
          value:
            summary === null || summary.unrealisedReturn === null
              ? NO_VALUE
              : formatPercent(summary.unrealisedReturn),
          colour: profitColour(summary?.unrealisedReturn ?? 0),
        },
        gain('Realised P&L', profit.realisedPnl),
        {
          label: 'Cash income',
          value: formatCurrency(profit.cashIncome, currency),
        },
      ]}
    />
  )
}

export default ValuationSummary
