import { formatCurrency, formatDate, formatProfit } from '../../lib/format'
import { profitColour } from '../../lib/profit'
import { SUMMARY_BACKGROUND } from '../../lib/styles'
import type { CashBalance, CashPage } from './api'
import CashWarnings, { type ReviewActivity } from './CashWarnings'
import type { Cash } from './useCash'

function Sources({ totals }: { totals: CashBalance }) {
  const { currency, deposits, withdrawals, trade_cash, income } = totals
  const amounts = [
    { label: 'Deposits', value: deposits, colour: 'bg-blue-600' },
    { label: 'Withdrawals', value: '-' + withdrawals, colour: 'bg-amber-500' },
    { label: 'Net trades', value: trade_cash, colour: 'bg-violet-500' },
    { label: 'Income', value: income, colour: 'bg-teal-600' },
  ]
  const largest = Math.max(...amounts.map(({ value }) => Math.abs(Number(value))))
  return (
    <dl className="grid min-w-0 grid-cols-[minmax(0,1fr)_fit-content(48%)] content-center gap-3 px-4 py-5 text-sm sm:gap-4 sm:px-6">
      {amounts.map(({ label, value, colour }) => (
        <div key={label} className="col-span-2 grid grid-cols-subgrid items-center">
          <dt className="flex items-center gap-2 whitespace-nowrap text-slate-700 sm:gap-3">
            <span className="w-21 shrink-0 sm:w-24">{label}</span>
            <span
              aria-hidden="true"
              className="h-1.5 grow overflow-hidden rounded-full bg-slate-100"
            >
              <span
                className={'block h-full rounded-full ' + colour}
                style={{ width: (largest ? (Math.abs(Number(value)) / largest) * 100 : 0) + '%' }}
              />
            </span>
          </dt>
          <dd className={'ml-auto text-right font-semibold sm:text-base ' + profitColour(value)}>
            {formatProfit(value, currency)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

interface Props {
  cash: Cash
  page: CashPage
  onReview: ReviewActivity
  onHistory: (currency: string) => void
}

export default function CashBreakdown({ cash, page, onReview, onHistory }: Props) {
  const { filters, isRefreshing } = cash
  const balances = page.balances.filter((b) => !filters.currency || b.currency === filters.currency)
  const single = balances.length === 1
  if (!balances.length) return null
  return (
    <section
      aria-label="Cash summary"
      aria-busy={isRefreshing}
      className={'grid gap-4 tabular-nums wrap-anywhere ' + (single ? '' : 'lg:grid-cols-2')}
    >
      {balances.map((totals) => (
        <div key={totals.currency} className="min-w-0 space-y-3">
          <div
            className={
              'grid overflow-hidden rounded-xl border border-slate-200 bg-white ' +
              (single ? 'md:grid-cols-[5fr_7fr]' : 'md:max-lg:grid-cols-[5fr_7fr]')
            }
          >
            <div
              className={
                SUMMARY_BACKGROUND +
                ' flex min-w-0 flex-col justify-center gap-3 px-5 py-4 text-sm text-slate-300 sm:px-7 sm:py-5'
              }
            >
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <h2 className="font-medium text-slate-200">
                    {totals.currency}{' '}
                    {totals.first_shortfall_on || totals.oversold ? 'net movement' : 'cash balance'}
                  </h2>
                  <p className="text-xs">
                    {isRefreshing ? 'Updating…' : 'Through ' + formatDate(page.as_of)}
                  </p>
                </div>
                <p className="mt-1 text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[2.5rem] lg:leading-tight">
                  {formatCurrency(totals.balance, totals.currency)}
                </p>
              </div>
              <div className="border-t border-white/20 pt-1">
                <button
                  type="button"
                  disabled={isRefreshing}
                  className="inline-flex min-h-11 items-center gap-2 rounded font-medium text-blue-200 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:min-h-9"
                  onClick={() => onHistory(totals.currency)}
                >
                  View {totals.currency} history
                  <svg
                    aria-hidden="true"
                    className="size-4"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 10h14m-6-6 6 6-6 6" />
                  </svg>
                </button>
              </div>
            </div>
            <Sources totals={totals} />
          </div>
          {!isRefreshing && (
            <CashWarnings
              totals={totals}
              onReview={
                filters.asOf === totals.first_shortfall_on && !filters.kind && !filters.dateFrom
                  ? undefined
                  : onReview
              }
            />
          )}
        </div>
      ))}
    </section>
  )
}
