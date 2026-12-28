import { useState } from 'react'

import type { TradePage } from '../../api/types'
import { formatCount, formatCurrency, formatDate } from '../../lib/format'
import { FOCUS_OUTLINE } from '../../lib/styles'

interface Props {
  page: TradePage
  filtered: boolean
  busy: boolean
}

function TradeValues({ activity }: Pick<TradePage, 'activity'>) {
  const [expanded, setExpanded] = useState(false)
  return (
    <div className="min-w-0 self-center px-4 sm:px-6">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="trade-values"
        onClick={() => setExpanded(!expanded)}
        className={
          'group flex min-h-12 w-full items-center gap-2 text-sm font-semibold sm:hidden ' +
          FOCUS_OUTLINE
        }
      >
        Trade values
        <span className="ml-auto text-xs font-medium text-slate-600">
          {activity.length === 1
            ? activity[0].currency
            : formatCount(activity.length, 'currency', 'currencies')}
        </span>
        <svg
          aria-hidden="true"
          className="size-4 group-aria-expanded:rotate-180"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path d="m3 6 5 5 5-5" />
        </svg>
      </button>
      <div id="trade-values" className={expanded ? '' : 'max-sm:hidden'}>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-4 max-sm:sr-only">
          <h2 className="text-base font-semibold">Trade values</h2>
          <span className="text-xs text-slate-600">Buy and sell values exclude fees</span>
        </div>
        <div className="divide-y divide-slate-200 pb-1 sm:grid sm:grid-cols-[auto_1fr_1fr_0.8fr] sm:gap-x-4 sm:overflow-x-auto">
          {activity.map(({ currency, purchases, sales, fees }, index) => (
            <div
              key={currency}
              role="group"
              aria-label={currency}
              className="py-3 sm:col-span-full sm:grid sm:grid-cols-subgrid sm:items-end"
            >
              <div className="mb-1 flex items-center justify-between">
                <span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                  {currency}
                </span>
                <span className="text-xs text-slate-600 sm:hidden">Before fees</span>
              </div>
              <dl className="grid gap-y-1.5 text-sm tabular-nums sm:col-span-3 sm:grid-cols-subgrid">
                {[
                  ['Buy value', purchases],
                  ['Sell value', sales],
                  ['Fees', fees],
                ].map(([label, amount]) => (
                  <div
                    key={label}
                    className="flex flex-wrap items-baseline gap-x-2 sm:block sm:text-right"
                  >
                    <dt className={'text-slate-600' + (index ? ' sm:sr-only' : ' sm:mb-1')}>
                      {label}
                    </dt>
                    <dd className="ml-auto text-base font-semibold max-sm:wrap-anywhere sm:text-lg sm:whitespace-nowrap">
                      {formatCurrency(amount, currency)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function TradeOverview({ page: { activity, total }, filtered, busy }: Props) {
  if (!activity || (!activity.length && !filtered)) return null
  const buys = activity.reduce((sum, group) => sum + group.buys, 0)
  const securities = activity.reduce((sum, group) => sum + group.securities, 0)
  const dates = activity.flatMap((group) => [group.first_date, group.last_date]).sort()
  const first = dates[0]
  const last = dates[dates.length - 1]

  return (
    <section
      aria-label="Trade activity"
      aria-busy={busy}
      className="grid min-w-0 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 lg:grid-cols-[5fr_7fr]"
    >
      <div className="flex min-w-0 flex-col justify-between gap-5 bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 px-5 py-4 text-white tabular-nums sm:px-7 sm:py-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-slate-200">
            <h2>
              {busy ? 'Updating activity…' : filtered ? 'Filtered activity' : 'Trade activity'}
            </h2>
            {first && (
              <p className="text-xs font-normal text-slate-300">
                {formatDate(first)}
                {first !== last && ' – ' + formatDate(last)}
              </p>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="text-3xl font-semibold tracking-tight wrap-anywhere sm:text-4xl">
              {formatCount(total, 'trade', 'trades')}
            </p>
            <p className="text-sm text-slate-300">
              {formatCount(securities, 'security', 'securities')}
            </p>
          </div>
        </div>
        <div>
          <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-slate-700">
            {total > 0 && (
              <>
                <span className="bg-blue-400" style={{ width: (buys / total) * 100 + '%' }} />
                <span className="flex-1 bg-teal-400" />
              </>
            )}
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm font-medium">
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full bg-blue-400" />
              {formatCount(buys, 'buy', 'buys')}
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full bg-teal-400" />
              {formatCount(total - buys, 'sell', 'sells')}
            </span>
          </div>
        </div>
      </div>
      {activity.length ? (
        <TradeValues activity={activity} />
      ) : (
        <p className="self-center px-4 py-3 text-sm text-slate-600 sm:px-6">
          Adjust the ticker, side or date range to show trade values.
        </p>
      )}
    </section>
  )
}
