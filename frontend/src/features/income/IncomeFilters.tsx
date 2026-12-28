import type { Security } from '../../api/types'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import { FOCUS_OUTLINE, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import type { PaymentFilters, PaymentSort } from './api'
import { PAYMENT_COLUMNS } from './payments'
import { ALL_PAYMENTS, type Income } from './useIncome'

interface Props {
  income: Income
  securities: Security[]
}

function CardSort({ income: { sort, sortBy } }: Pick<Props, 'income'>) {
  const label = sort.direction === 'ascending' ? 'Sort descending' : 'Sort ascending'
  return (
    <div className="flex min-w-0 items-end gap-2 max-lg:col-span-2 sm:ml-auto">
      <label className="flex min-w-0 flex-1 flex-col gap-1">
        Sort by
        <select
          className={TEXT_INPUT + ' sm:w-auto ' + FOCUS_OUTLINE}
          value={sort.key}
          onChange={(event) => sortBy(event.target.value as PaymentSort)}
        >
          {Object.entries(PAYMENT_COLUMNS).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <Button
        variant="secondary"
        className="size-11 shrink-0 p-0 sm:size-10"
        aria-label={label}
        title={label}
        onClick={() => sortBy(sort.key)}
      >
        <span aria-hidden="true">{sort.direction === 'ascending' ? '↑' : '↓'}</span>
      </Button>
    </div>
  )
}

export default function IncomeFilters({ income, securities }: Props) {
  const { filters, filter, years, report, comparison, setCurrency, layout, view, isRefreshing } =
    income
  const analytics = view === 'Analytics'
  const currencies = [...new Set(securities.map((s) => s.currency))].sort()
  const tickers = securities.map((s) => s.ticker)
  const active =
    filters.ticker || filters.year || (!analytics && (filters.kind || filters.currency))
  const field = 'flex min-w-0 flex-col gap-1'
  const year = filters.year || report?.as_of.slice(0, 4) || ''

  function change(changes: Partial<PaymentFilters>) {
    const next = { ...filters, ...changes }
    const stock = securities.find((s) => s.ticker === next.ticker)
    if (next.currency && stock && stock.currency !== next.currency) {
      if (changes.currency) next.ticker = ''
      else next.currency = ''
    }
    if (changes.currency !== undefined) setCurrency(next.currency)
    filter(next)
  }

  return (
    <div className="grid min-w-0 grid-cols-2 items-end gap-3 text-sm text-slate-700 sm:flex sm:flex-wrap sm:[&>label]:w-40">
      <label className={field}>
        Ticker
        <Select
          label="Ticker"
          allLabel="All tickers"
          options={tickers}
          value={filters.ticker}
          keepSelection
          fullWidth
          onChange={(ticker) => change({ ticker })}
        />
      </label>
      <label className={field}>
        Calendar year
        <select
          className={TEXT_INPUT + ' ' + FOCUS_OUTLINE}
          value={year}
          onChange={(e) => change({ year: e.target.value })}
        >
          {!analytics && <option value="">All years</option>}
          {analytics && !year && <option value="">Current year</option>}
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </label>
      {!analytics && (
        <label className={field + ' max-[24rem]:col-span-2'}>
          Income type
          <select
            className={TEXT_INPUT + ' ' + FOCUS_OUTLINE}
            value={filters.kind}
            onChange={(e) => change({ kind: e.target.value as PaymentFilters['kind'] })}
          >
            <option value="">All types</option>
            <option value="dividend">Dividend</option>
            <option value="distribution">Distribution</option>
          </select>
        </label>
      )}
      {!analytics && (currencies.length > 1 || filters.currency) && (
        <label className={field + ' max-[24rem]:col-span-2'}>
          Currency
          <Select
            label="Currency"
            allLabel="All currencies"
            options={currencies}
            value={filters.currency}
            keepSelection
            fullWidth
            onChange={(currency) => change({ currency })}
          />
        </label>
      )}
      {analytics && report && report.currencies.length > 1 && (
        <label className={field}>
          Income currency
          <select
            className={TEXT_INPUT + ' ' + FOCUS_OUTLINE}
            disabled={isRefreshing}
            value={comparison?.currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {report.currencies.map(({ currency }) => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </label>
      )}
      {active && (
        <button
          className={
            TEXT_LINK + ' min-h-11 px-1 max-sm:col-start-2 max-sm:justify-self-end sm:min-h-10'
          }
          type="button"
          onClick={() => {
            filter(analytics ? { ...filters, ticker: '', year: '' } : ALL_PAYMENTS)
            setCurrency('')
          }}
        >
          Clear filters
        </button>
      )}
      {!analytics && layout === 'Cards' && <CardSort income={income} />}
    </div>
  )
}
