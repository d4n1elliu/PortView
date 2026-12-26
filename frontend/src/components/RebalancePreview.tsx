import type { Simulation } from '../api/allocation'
import { formatCurrency, formatQuantity } from '../lib/format'
import Alert from './ui/Alert'
import Card from './ui/Card'
import TickerLink from './TickerLink'

export default function RebalancePreview({
  simulation,
  currency,
}: {
  simulation: Simulation
  currency: string
}) {
  const money = (amount: string) => formatCurrency(amount, currency)
  const { trades, cash_reserve, projected_cash } = simulation
  return (
    <Card title="Rebalance preview" aside="Simulation only">
      <p className="text-sm text-slate-600">
        No trades will be placed. Sales fund the largest shortfalls first. Estimates use closing
        prices and whole units except for full exits. Fees, tax and price changes are excluded.
      </p>
      <dl className="my-4 grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 text-sm tabular-nums sm:grid-cols-4">
        {[
          ['Sales', money(simulation.sales)],
          ['Purchases', money(simulation.purchases)],
          ['Target cash', money(cash_reserve)],
          [
            'Projected cash',
            money(projected_cash) + ' · ' + formatQuantity(simulation.projected_cash_pct) + '%',
          ],
        ].map(([name, value]) => (
          <div key={name}>
            <dt className="text-slate-600">{name}</dt>
            <dd className="mt-1 font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {Number(projected_cash) < Number(cash_reserve) && (
        <Alert variant="warning">
          Whole-unit sales leave projected cash below the target. No additional cash is spent.
        </Alert>
      )}
      {trades.length === 0 ? (
        <p className="text-sm">No trades fit these targets at current prices and available cash.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm tabular-nums">
          {trades.map((trade) => (
            <li
              key={trade.ticker}
              className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span
                  className={
                    trade.side === 'BUY'
                      ? 'font-semibold text-teal-700'
                      : 'font-semibold text-indigo-700'
                  }
                >
                  {trade.side === 'BUY' ? 'Buy' : 'Sell'}
                </span>
                <TickerLink ticker={trade.ticker} />
                <span className="text-slate-600">
                  {formatQuantity(trade.units)} × {formatCurrency(trade.price, currency, 6)}
                </span>
              </div>
              <div className="text-right">
                <span className="font-medium">{money(trade.amount)}</span>
                <p className="text-xs text-slate-600">
                  Projected weight {formatQuantity(trade.projected_pct)}%
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
