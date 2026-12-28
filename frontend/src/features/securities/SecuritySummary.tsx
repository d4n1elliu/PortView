import type { Holding, SecurityHistory } from '../../api/types'
import DayChange from '../../components/DayChange'
import Profit from '../../components/Profit'
import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import Card from '../../components/ui/Card'
import {
  formatCurrency,
  formatDate,
  formatPercent,
  formatQuantity,
  NO_VALUE,
} from '../../lib/format'
import { SUMMARY_BACKGROUND } from '../../lib/styles'

interface Props {
  holding: Holding
  history?: SecurityHistory
}

export function SecuritySummary({ holding, history }: Props) {
  const { currency, market_value, unrealised_pnl, unrealised_return } = holding
  const latest = history?.prices.at(-1)
  const close = history ? latest?.close : holding.last_price
  const price = history ? { ...history, price_date: latest?.date ?? null } : holding
  const stale = price.price_status === 'stale'
  const missing = price.price_status === 'missing'

  return (
    <>
      <section
        aria-label="Security summary"
        className="grid min-w-0 grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm tabular-nums wrap-anywhere shadow-xs lg:grid-cols-[1.25fr_1fr_1fr_1fr]"
      >
        <dl
          className={
            SUMMARY_BACKGROUND +
            ' col-span-2 grid grid-cols-2 items-center gap-3 px-4 py-4 text-slate-200 sm:px-6 sm:py-5 lg:gap-5'
          }
        >
          <div className="space-y-1">
            <dt>Latest close · {currency}</dt>
            <dd className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              {close == null ? NO_VALUE : formatCurrency(close, currency, 6)}
            </dd>
            <dd className="text-xs">
              {price.price_date
                ? formatDate(price.price_date)
                : missing
                  ? 'No price stored'
                  : NO_VALUE}
            </dd>
          </div>
          <div className="space-y-1 border-l border-slate-600 pl-3 sm:pl-6">
            <dt>Day change</dt>
            <dd className="flex min-h-8 items-center text-lg font-semibold text-white sm:min-h-9">
              <DayChange price={price} />
            </dd>
            <dd className="text-xs">
              {stale ? (
                <span
                  className="font-medium text-amber-200"
                  title="The latest close is more than three weekdays old"
                >
                  Stale price
                </span>
              ) : price.previous_price_date ? (
                'Since ' + formatDate(price.previous_price_date)
              ) : (
                'Unavailable'
              )}
            </dd>
          </div>
        </dl>
        <dl className="grid content-center gap-1 px-4 py-4 sm:px-6">
          <dt className="text-slate-600">Market value</dt>
          <dd className="text-lg font-semibold tracking-tight sm:text-2xl">
            {market_value == null ? NO_VALUE : formatCurrency(market_value, currency)}
          </dd>
          <dd className="text-xs text-slate-600">
            {Number(holding.quantity) === 0
              ? 'No open position'
              : formatQuantity(holding.quantity) +
                (Number(holding.quantity) === 1 ? ' unit' : ' units')}
          </dd>
        </dl>
        <dl className="grid content-center gap-1 border-l border-slate-200 px-4 py-4 sm:px-6">
          <dt className="text-slate-600">Unrealised P&amp;L</dt>
          <dd className="text-lg font-semibold tracking-tight sm:text-2xl">
            {unrealised_pnl == null ? (
              NO_VALUE
            ) : (
              <Profit
                amount={unrealised_pnl}
                currency={currency}
                returnOnCost={unrealised_return}
              />
            )}
          </dd>
        </dl>
      </section>
      {missing && Number(holding.quantity) > 0 && (
        <Alert variant="warning">
          No closing price is available. This position is excluded from market value and allocation.
        </Alert>
      )}
      {Number(holding.oversold_quantity) > 0 && (
        <Alert variant="warning">
          Sales exceeded recorded holdings by {formatQuantity(holding.oversold_quantity)} units.
          Check the trade history before relying on this position.
        </Alert>
      )}
    </>
  )
}

export function PositionDetails({ holding }: Pick<Props, 'holding'>) {
  const { currency, average_cost, cost_basis, realised_pnl, cash_income, weight } = holding
  const open = Number(holding.quantity) > 0
  const details = [
    ['Quantity', formatQuantity(holding.quantity)],
    ['Average cost', average_cost == null ? NO_VALUE : formatCurrency(average_cost, currency, 6)],
    ['Cost basis', formatCurrency(cost_basis, currency)],
    ['Weight of priced holdings', weight == null ? NO_VALUE : formatPercent(Number(weight))],
    ['Realised P&L', <Profit key="profit" amount={realised_pnl} currency={currency} />],
    ['Cash income', formatCurrency(cash_income, currency)],
  ] as const

  return (
    <Card
      title="Position details"
      aside={<Badge tone={open ? 'positive' : 'neutral'}>{open ? 'Open' : 'Not held'}</Badge>}
    >
      <dl className="divide-y divide-slate-100 text-sm tabular-nums wrap-anywhere">
        {details.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-3 last:pb-0"
          >
            <dt className="text-slate-600">{label}</dt>
            <dd className="ml-auto text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
