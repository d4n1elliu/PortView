import Alert from '../../components/ui/Alert'
import { formatCurrency, formatDate, formatProfit } from '../../lib/format'
import type { CashBalance } from './api'

export default function CashBreakdown({ totals, asOf }: { totals: CashBalance; asOf: string }) {
  const {
    currency,
    balance,
    deposits,
    withdrawals,
    trade_cash,
    income,
    first_shortfall_on,
    oversold,
  } = totals
  const parts = [
    ['Deposits', formatProfit(deposits, currency)],
    ['Withdrawals', formatProfit(-Number(withdrawals), currency)],
    ['Net trades', formatProfit(trade_cash, currency)],
    ['Income', formatProfit(income, currency)],
  ]
  return (
    <section className="space-y-3">
      <div className="rounded-lg border border-slate-200 bg-white p-5 tabular-nums wrap-anywhere lg:flex lg:items-center">
        <div className="lg:w-1/4 lg:pr-4">
          <h2 className="text-sm font-medium text-slate-600">
            {currency} {first_shortfall_on || oversold ? 'net movement' : 'cash balance'}
          </h2>
          <p className="mt-1 text-2xl font-semibold">{formatCurrency(balance, currency)}</p>
          <p className="mt-1 text-xs text-slate-500">Through {formatDate(asOf)}</p>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-4 lg:mt-0 lg:flex-1 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          {parts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="mt-1 font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {first_shortfall_on && (
        <Alert variant="warning">
          {currency} cash first fell below zero on {formatDate(first_shortfall_on)}. Check your
          statement and record any missing deposits on or before that date.
        </Alert>
      )}
      {oversold && (
        <Alert variant="warning">
          Review {currency} sales that exceeded the units held. Cash includes only the proceeds for
          units held.
        </Alert>
      )}
    </section>
  )
}
