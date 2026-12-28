import { useRef, useState } from 'react'

import ViewSwitch from '../../components/ui/ViewSwitch'
import { formatDate } from '../../lib/format'
import { FOCUS_OUTLINE, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import type { CashFilters } from './api'
import { ALL_CASH, CASH_VIEWS, type Cash } from './useCash'

const types = {
  '': 'All types',
  transfers: 'Transfers only',
  deposit: 'Deposits',
  withdrawal: 'Withdrawals',
  buy: 'Buys',
  sell: 'Sales',
  dividend: 'Dividends',
  distribution: 'Distributions',
} satisfies Record<CashFilters['kind'], string>

const historicalViews = ['Activity', 'Balance history'] as const

export default function CashControls({ cash }: { cash: Cash }) {
  const { view, setView, filters, filter, currencies, today, report, unknownCurrency } = cash
  const [expanded, setExpanded] = useState(false)
  const currencyControl = useRef<HTMLSelectElement>(null)
  const { currency, dateFrom, asOf, kind } = filters
  const history = view === 'Balance history'
  const code = history ? currency || report?.closing.currency || currencies[0] : currency
  const active = currency || dateFrom || asOf || (!history && kind)
  const singleDay = dateFrom === asOf
  const selection = [
    code,
    !history && kind && types[kind],
    dateFrom && (singleDay ? formatDate(dateFrom) : 'From ' + formatDate(dateFrom)),
    asOf && !singleDay && 'To ' + formatDate(asOf),
  ]
    .filter(Boolean)
    .join(' · ')
  const label = 'flex min-w-0 flex-col gap-1'
  const control = TEXT_INPUT + ' ' + FOCUS_OUTLINE
  const date = control + ' max-sm:px-2 max-[23rem]:px-1'
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 max-sm:mb-4">
      <div className="max-sm:w-full max-sm:[&>div]:w-full max-sm:[&_button]:grow max-[23rem]:[&_button]:px-1 max-[23rem]:[&_button]:text-xs">
        <ViewSwitch
          label="Cash view"
          options={asOf ? historicalViews : CASH_VIEWS}
          value={view}
          onChange={setView}
        />
      </div>
      {view !== 'Import history' && (
        <div className="min-w-0 text-sm text-slate-700 max-md:w-full">
          <button
            type="button"
            className={
              'group flex min-h-11 w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium sm:hidden ' +
              FOCUS_OUTLINE
            }
            aria-controls="cash-filters"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            Filters
            <span className="ml-auto text-right text-xs text-slate-600">
              {selection || 'All activity'}
            </span>
            <svg
              aria-hidden="true"
              className="size-4 shrink-0 group-aria-expanded:rotate-180"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="m3 6 5 5 5-5" />
            </svg>
          </button>
          <div
            id="cash-filters"
            className={
              'grid grid-cols-2 items-end gap-3 md:flex md:flex-wrap ' +
              (expanded ? 'max-sm:mt-3' : 'max-sm:hidden')
            }
          >
            <label
              className={
                label +
                (history ? ' max-sm:col-span-2' : ' max-[24rem]:col-span-2') +
                ' md:w-36 lg:w-40'
              }
            >
              Currency
              <select
                ref={currencyControl}
                className={control}
                value={code}
                onChange={(e) => filter({ currency: e.target.value })}
              >
                {!history && <option value="">All currencies</option>}
                {unknownCurrency && <option value={currency}>{currency} (unavailable)</option>}
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            {!history && (
              <label className={label + ' max-[24rem]:col-span-2 md:w-36 lg:w-40'}>
                Activity type
                <select
                  className={control}
                  value={kind}
                  onChange={(e) => filter({ kind: e.target.value as CashFilters['kind'] })}
                >
                  {Object.entries(types).map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={label}>
              From date
              <input
                type="date"
                className={date}
                max={asOf || today}
                value={dateFrom}
                onChange={(e) => filter({ dateFrom: e.target.value })}
              />
            </label>
            <label className={label}>
              As of
              <input
                type="date"
                className={date}
                max={today}
                value={asOf}
                onChange={(e) => filter({ asOf: e.target.value })}
              />
            </label>
            {active && (
              <button
                type="button"
                className={
                  TEXT_LINK +
                  ' min-h-11 px-1 max-md:col-start-2 max-md:justify-self-end sm:min-h-10'
                }
                onClick={() => {
                  currencyControl.current?.focus()
                  filter(history ? { ...ALL_CASH, kind } : ALL_CASH)
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
