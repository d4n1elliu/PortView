import type { Simulation } from '../../api/allocation'
import TickerLink from '../../components/TickerLink'
import Alert from '../../components/ui/Alert'
import { formatCount, formatCurrency, formatQuantity } from '../../lib/format'
import { percent, type Position } from './weights'

interface Props {
  simulation: Simulation
  positions: Position[]
  currency: string
}

const tradeRow = 'grid-cols-2 items-center gap-3 px-4 sm:px-6 md:grid-cols-[1fr_1fr_1.2fr_1fr]'

export default function RebalancePreview({ simulation, positions, currency }: Props) {
  const money = (amount: string) => formatCurrency(amount, currency)
  const { trades, cash_reserve, projected_cash, projected_cash_pct } = simulation
  const current = new Map(positions.map((row) => [row.ticker, row.weight_pct]))
  const totals = [
    ['Sales', money(simulation.sales)],
    ['Purchases', money(simulation.purchases)],
    ['Target cash', money(cash_reserve)],
    ['Projected cash', money(projected_cash) + ' · ' + percent(projected_cash_pct)],
  ]

  return (
    <section
      id="rebalance"
      tabIndex={-1}
      aria-labelledby="rebalance-title"
      className="min-w-0 scroll-mt-4 rounded-xl border border-slate-200 bg-white text-sm"
    >
      <div className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="rebalance-title" className="text-lg font-semibold">
            Rebalance preview
          </h2>
          <span className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800">
            Simulation only · {formatCount(trades.length, 'trade', 'trades')}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-slate-200 tabular-nums ring-1 ring-slate-200 lg:grid-cols-4">
          {totals.map(([label, value]) => (
            <div key={label} className="min-w-0 bg-slate-50 p-3 last:bg-blue-50 sm:px-4">
              <dt className="text-xs font-medium text-slate-600">{label}</dt>
              <dd className="mt-1 font-semibold wrap-anywhere sm:text-base">{value}</dd>
            </div>
          ))}
        </dl>
        {Number(projected_cash) < Number(cash_reserve) && (
          <Alert variant="warning">
            Whole-unit sales leave projected cash below the target. No additional cash is spent.
          </Alert>
        )}
        {!trades.length && <p>No trades fit these targets at current prices and available cash.</p>}
      </div>
      {trades.length > 0 && (
        <>
          <div
            aria-hidden="true"
            className={
              tradeRow +
              ' hidden border-t border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-600 md:grid'
            }
          >
            <span>Trade</span>
            <span>Units × price</span>
            <span className="text-right">Current → projected</span>
            <span className="text-right">Trade value</span>
          </div>
          <ul
            aria-label="Simulated trades"
            className="divide-y divide-slate-100 border-t border-slate-200 tabular-nums"
          >
            {trades.map((trade) => (
              <li key={trade.ticker} className={tradeRow + ' grid py-3 wrap-anywhere'}>
                <div className="flex flex-wrap items-center gap-2 text-blue-800 [&_a]:font-semibold">
                  <span
                    className={
                      'inline-block w-12 rounded-md py-1 text-center text-xs font-semibold ' +
                      (trade.side === 'BUY'
                        ? 'bg-teal-50 text-teal-800'
                        : 'bg-indigo-50 text-indigo-800')
                    }
                  >
                    {trade.side === 'BUY' ? 'Buy' : 'Sell'}
                  </span>
                  <TickerLink ticker={trade.ticker} />
                </div>
                <div className="text-slate-600 max-md:order-3">
                  <span className="sr-only">Units × price </span>
                  {formatQuantity(trade.units)} × {formatCurrency(trade.price, currency, 6)}
                </div>
                <div className="text-right max-md:order-4">
                  <p className="text-xs text-slate-600 md:sr-only">Current → projected</p>
                  <p className="font-medium">
                    {percent(current.get(trade.ticker) ?? null)}
                    <span className="px-1 text-slate-500">→</span>
                    {percent(trade.projected_pct)}
                  </p>
                </div>
                <div className="text-right font-semibold max-md:order-2">
                  <span className="sr-only">Trade value </span>
                  {money(trade.amount)}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-6">
        No trades will be placed. Sales fund the largest shortfalls first. Estimates use closing
        prices and whole units except for full exits. Fees, tax and price changes are excluded.
      </p>
    </section>
  )
}
