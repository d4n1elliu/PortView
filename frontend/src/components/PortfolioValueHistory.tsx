import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { getPortfolioValueHistory } from '../api/portfolio'
import type {
  PerformancePeriod,
  PortfolioValueHistory as History,
  PortfolioValuePoint,
} from '../api/types'
import { useApiQuery } from '../hooks/useApiQuery'
import { CHART_COLOURS } from '../lib/chartStyle'
import { formatCompactCurrency, formatCurrency, formatDate, NO_VALUE } from '../lib/format'
import { PERIOD_LABELS } from '../lib/performance'
import { ACTION_BUTTON, FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT } from '../lib/styles'
import { ROUTES } from '../routes'
import Alert from './ui/Alert'
import Card from './ui/Card'
import LoadState from './ui/LoadState'
import Pagination from './ui/Pagination'
import ScrollableTable from './ui/ScrollableTable'
import Profit from './Profit'
import ReturnComparison from './ReturnComparison'
import TimeSeriesChart from './ui/TimeSeriesChart'
import type { TimeSeriesLine } from './ui/TimeSeriesChart'
import ViewSwitch from './ui/ViewSwitch'

const PAGE_SIZE = 10
const views = ['Value vs deposits', 'Holdings and cash'] as const

export default function PortfolioValueHistory({ currencies }: { currencies: string[] }) {
  const [currency, setCurrency] = useState(currencies[0])
  const [period, setPeriod] = useState<PerformancePeriod>('inception')
  const load = useCallback(
    (signal: AbortSignal) => getPortfolioValueHistory(currency, period, signal),
    [currency, period],
  )
  const { state, reload } = useApiQuery(load)
  const selectStyle = TEXT_INPUT + ' ' + FOCUS_OUTLINE + ' w-auto!'
  return (
    <Card
      title="Portfolio value over time"
      aside={
        <div className="flex flex-wrap items-center gap-2">
          {currencies.length === 1 ? (
            currency
          ) : (
            <select
              className={selectStyle}
              aria-label="Value history currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              {currencies.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          )}
          <select
            className={selectStyle}
            aria-label="Value history period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as PerformancePeriod)}
          >
            {Object.entries(PERIOD_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      }
    >
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading portfolio values…"
        emptyText="No cash or trade activity for this currency."
        isEmpty={(data) => !data.points.length}
      >
        {(history) => <ValueBreakdown history={history} />}
      </LoadState>
    </Card>
  )
}

function money(amount: string | null, currency: string) {
  return amount === null ? NO_VALUE : formatCurrency(amount, currency)
}

function ValueBreakdown({ history }: { history: History }) {
  const { currency, points, opening_value, investment_change, cash_incomplete_from } = history
  const first = points[0]
  const last = points[points.length - 1]
  const missing =
    points.some((p) => p.holdings === null) || (opening_value === null && !cash_incomplete_from)
  const stale = points.some((p) => p.stale)
  const [view, setView] = useState<(typeof views)[number]>(
    points.some((p) => p.total !== null) ? views[0] : views[1],
  )
  const stats = [
    { label: 'Opening value', value: money(opening_value, currency) },
    { label: 'Deposits', value: money(history.deposits, currency) },
    { label: 'Withdrawals', value: money(history.withdrawals, currency) },
    { label: 'Closing value', value: money(last.total, currency) },
  ]

  return (
    <div className="@container/history space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <dl className="flex flex-wrap items-baseline gap-x-2">
            <dt className="text-sm font-medium text-slate-700">Investment change</dt>
            <dd className="text-[min(1.125rem,9cqi)] font-semibold tracking-tight tabular-nums wrap-anywhere">
              {investment_change === null ? (
                NO_VALUE
              ) : (
                <Profit amount={investment_change} currency={currency} />
              )}
            </dd>
          </dl>
          <p className={MUTED_TEXT}>
            {first.date !== last.date && formatDate(first.date) + ' – '}
            {formatDate(last.date)}
          </p>
        </div>
        {points.length > 1 && (
          <ViewSwitch label="Value history view" options={views} value={view} onChange={setView} />
        )}
      </div>
      {(cash_incomplete_from || missing || stale) && (
        <Alert variant="warning">
          {cash_incomplete_from && (
            <p>
              Cash and totals are unavailable from {formatDate(cash_incomplete_from)}. Check for
              missing deposits or sales beyond the units held.
            </p>
          )}
          {missing && 'Missing prices leave gaps in holdings and total value. '}
          {stale && 'Stale closes are marked in the table.'}
        </Alert>
      )}
      {points.length > 1 && (
        <ValueChart points={points} currency={currency} breakdown={view === views[1]} />
      )}
      <dl className="grid gap-x-4 gap-y-2 border-y border-slate-100 py-3 @sm/history:grid-cols-2 @min-[43rem]/history:grid-cols-4">
        {stats.map(({ label, value }) => (
          <div
            key={label}
            className="@container flex flex-wrap items-baseline gap-x-2 gap-y-1 @sm/history:block"
          >
            <dt className="flex-1 text-sm text-slate-600">{label}</dt>
            <dd className="ml-auto text-[min(1.125rem,9cqi)] font-semibold tracking-tight tabular-nums wrap-anywhere @sm/history:mt-1">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className={MUTED_TEXT}>
        Investment change excludes deposits and withdrawals.{' '}
        {points.length > 1 &&
          (view === views[0]
            ? 'Total value includes holdings and cash. Net deposits are all deposits less withdrawals since inception.'
            : 'Cash includes transfers, trade proceeds, purchases, fees and income.')}
      </p>
      {(cash_incomplete_from || missing || last.stale) && (
        <div className="flex flex-wrap gap-2">
          {missing && (
            <Link to={ROUTES.holdings} className={ACTION_BUTTON}>
              Review holdings
            </Link>
          )}
          {cash_incomplete_from ? (
            <>
              <Link to={ROUTES.cash} className={ACTION_BUTTON}>
                Review cash activity
              </Link>
              <Link
                to={ROUTES.dataQuality}
                state={{ currency, returnsOnly: true }}
                className={ACTION_BUTTON}
              >
                Check data quality
              </Link>
            </>
          ) : (
            (last.holdings === null || last.stale) && (
              <Link
                to={ROUTES.dataQuality}
                state={{ currency, category: 'Prices', returnsOnly: true }}
                className={ACTION_BUTTON}
              >
                Review current price issues
              </Link>
            )
          )}
        </div>
      )}
      {history.returns && <ReturnComparison returns={history.returns} currency={currency} />}
      <ValueTable points={points} currency={currency} />
    </div>
  )
}

interface SeriesProps {
  points: PortfolioValuePoint[]
  currency: string
}

function ValueChart({ points, currency, breakdown }: SeriesProps & { breakdown: boolean }) {
  const dates = useMemo(() => points.map((p) => p.date), [points])
  const lines = useMemo(() => {
    function line(
      key: 'total' | 'net_deposits' | 'holdings' | 'cash',
      name: string,
      dashed = false,
    ): TimeSeriesLine {
      return {
        name,
        values: points.map((p) => (p[key] === null ? null : Number(p[key]))),
        colour: dashed ? CHART_COLOURS.reference : CHART_COLOURS.primary,
        shade: dashed ? undefined : 'below',
        step: 'end',
        dashed,
      }
    }
    return breakdown
      ? [line('holdings', 'Holdings'), line('cash', 'Cash', true)]
      : [line('total', 'Total value'), line('net_deposits', 'Net deposits', true)]
  }, [points, breakdown])
  const formatValue = useCallback((value: number) => formatCurrency(value, currency), [currency])
  const formatAxisValue = useCallback(
    (value: number) => formatCompactCurrency(value, currency),
    [currency],
  )
  if (!lines.some((series) => series.values.some((value) => value !== null))) {
    return <p className={MUTED_TEXT}>No reliable values to plot for this view.</p>
  }
  return (
    <TimeSeriesChart
      hasDataTable
      label={
        (breakdown ? 'Holdings and cash' : 'Total portfolio value and net deposits') +
        ' in ' +
        currency
      }
      dates={dates}
      lines={lines}
      formatValue={formatValue}
      formatAxisValue={formatAxisValue}
    />
  )
}

function ValueTable({ points, currency }: SeriesProps) {
  const [offset, setOffset] = useState(0)
  const end = points.length - offset
  const rows = points.slice(Math.max(0, end - PAGE_SIZE), end).reverse()
  return (
    <details open={points.length === 1} className="border-t border-slate-200 pt-3 text-sm">
      <summary className={'cursor-pointer font-medium ' + FOCUS_OUTLINE}>
        Valuations by date
      </summary>
      <div className="mt-3">
        <ScrollableTable
          label={`Portfolio values and daily transfers in ${currency}`}
          className="w-full text-right whitespace-nowrap tabular-nums"
        >
          <thead className="text-xs text-slate-600">
            <tr>
              <th scope="col" className="py-2 text-left">
                Date
              </th>
              {['Holdings', 'Cash', 'Total value', 'Deposits', 'Withdrawals', 'Net deposits'].map(
                (label) => (
                  <th key={label} scope="col" className="py-2 pl-5">
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((p) => (
              <tr key={p.date}>
                <th scope="row" className="py-3 text-left font-medium">
                  {formatDate(p.date)}
                  {p.stale && <span className="ml-2 text-xs text-amber-800">Stale</span>}
                </th>
                <td className="pl-5">{money(p.holdings, currency)}</td>
                <td className="pl-5">{money(p.cash, currency)}</td>
                <td className="pl-5 font-semibold">{money(p.total, currency)}</td>
                <td className="pl-5">{money(p.deposits, currency)}</td>
                <td className="pl-5">{money(p.withdrawals, currency)}</td>
                <td className="pl-5">{money(p.net_deposits, currency)}</td>
              </tr>
            ))}
          </tbody>
        </ScrollableTable>
      </div>
      <Pagination offset={offset} pageSize={PAGE_SIZE} total={points.length} onChange={setOffset} />
    </details>
  )
}
