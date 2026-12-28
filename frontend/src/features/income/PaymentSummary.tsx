import { formatCount, formatCurrency, formatDate, formatPercent } from '../../lib/format'
import type { IncomePage } from './api'

type Totals = IncomePage['totals'][number]

function IncomeMix({ amounts, payments }: { amounts: Totals; payments?: number }) {
  const { currency, total, dividends, distributions } = amounts
  const share = Number(dividends) / Number(total)
  return (
    <div className="min-w-0 py-3 sm:py-4">
      {!payments && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold sm:mb-3">
          <span>Total income ({currency})</span>
          <span className="text-lg">{formatCurrency(total, currency)}</span>
        </div>
      )}
      <div className="flex items-center gap-4 sm:gap-7">
        {payments && (
          <div className="relative grid size-24 shrink-0 place-items-center sm:size-32">
            <svg
              aria-hidden="true"
              className="absolute inset-0 size-full -rotate-90"
              viewBox="0 0 100 100"
              fill="none"
              strokeWidth="12"
            >
              <circle cx="50" cy="50" r="43" className="stroke-teal-600" />
              <circle
                cx="50"
                cy="50"
                r="43"
                className="stroke-blue-600"
                pathLength="100"
                strokeDasharray={share * 100 + ' 100'}
              />
            </svg>
            <div className="relative w-3/4 text-center">
              <p className="text-xl font-semibold tracking-tight sm:text-2xl">{payments}</p>
              <p className="text-xs text-slate-600">{payments === 1 ? 'payment' : 'payments'}</p>
            </div>
          </div>
        )}
        <dl className="min-w-0 flex-1 divide-y divide-slate-100 text-sm">
          {[
            { label: 'Dividends', value: dividends, dot: 'bg-blue-600' },
            { label: 'Distributions', value: distributions, dot: 'bg-teal-600' },
          ].map(({ label, value, dot }) => (
            <div
              key={label}
              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-2.5 first:pt-0 last:pb-0 sm:gap-x-4"
            >
              <dt
                className={
                  'mr-auto flex items-center gap-2 text-slate-700' +
                  (payments ? ' max-sm:w-full' : '')
                }
              >
                <span className={'size-2.5 shrink-0 rounded-full ' + dot} />
                {label}
              </dt>
              <dd className="text-base font-semibold sm:text-lg">
                {formatCurrency(value, currency)}
              </dd>
              <dd className="text-right text-xs text-slate-600 sm:w-14 sm:text-sm">
                {formatPercent(Number(value) / Number(total))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {!payments && (
        <div
          aria-hidden="true"
          className="mt-2 h-2 overflow-hidden rounded-full bg-teal-600 sm:mt-3"
        >
          <div className="h-full bg-blue-600" style={{ width: share * 100 + '%' }} />
        </div>
      )}
    </div>
  )
}

export default function PaymentSummary({ page, busy }: { page: IncomePage; busy: boolean }) {
  const { first_date, last_date, totals, total, securities } = page
  const single = totals.length === 1 ? totals[0] : null
  if (!total) return null
  return (
    <section
      aria-label="Income summary"
      aria-busy={busy}
      className="grid min-w-0 overflow-hidden rounded-xl bg-white tabular-nums wrap-anywhere shadow-sm ring-1 ring-slate-200 max-sm:mb-4 lg:grid-cols-[5fr_7fr]"
    >
      <div className="flex min-w-0 flex-col justify-center gap-4 bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 px-5 py-4 text-sm text-slate-300 sm:px-7 sm:py-6">
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <h2 className="font-medium text-slate-200">
              {single ? 'Total income (' + single.currency + ')' : 'Income received'}
            </h2>
            <p className="text-xs">
              {busy ? 'Updating…' : formatCount(securities, 'security', 'securities')}
            </p>
          </div>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[2.5rem] lg:leading-tight">
            {single
              ? formatCurrency(single.total, single.currency)
              : formatCount(total, 'payment', 'payments')}
          </p>
          {!single && <p className="mt-1">Across {totals.length} currencies</p>}
        </div>
        {first_date && last_date && (
          <div className="flex items-center gap-2 border-t border-white/20 pt-3">
            <svg
              aria-hidden="true"
              className="size-4 shrink-0"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.5"
            >
              <rect x="2.5" y="4" width="15" height="13.5" rx="2" />
              <path d="M6 2v4m8-4v4M3 8.5h14" />
            </svg>
            <p>
              <time dateTime={first_date}>{formatDate(first_date)}</time>
              {last_date !== first_date && (
                <>
                  {' '}
                  – <time dateTime={last_date}>{formatDate(last_date)}</time>
                </>
              )}
            </p>
          </div>
        )}
      </div>
      <div className="min-w-0 self-center divide-y divide-slate-200 px-4 sm:px-7">
        {totals.map((row) => (
          <IncomeMix key={row.currency} amounts={row} payments={single ? total : undefined} />
        ))}
      </div>
    </section>
  )
}
