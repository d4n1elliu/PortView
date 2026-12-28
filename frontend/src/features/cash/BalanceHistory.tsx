import { useLayoutEffect, useRef } from 'react'

import ChartFigures from '../../components/ui/ChartFigures'
import type { Column } from '../../components/ui/DataTable'
import TimeSeriesChart from '../../components/ui/TimeSeriesChart'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { CHART_COLOURS } from '../../lib/chartStyle'
import { parseDate, toIsoDate } from '../../lib/dates'
import {
  formatCompactCurrency,
  formatCount,
  formatCurrency,
  formatDate,
  formatProfit,
} from '../../lib/format'
import { profitColour } from '../../lib/profit'
import { FOCUS_OUTLINE, SUMMARY_BACKGROUND, TEXT_LINK } from '../../lib/styles'
import type { CashHistory } from './api'
import CashWarnings, { type ReviewActivity } from './CashWarnings'
import type { Cash } from './useCash'

interface Props {
  cash: Cash
  report: CashHistory
  onReview: ReviewActivity
}

function startDate(end: string, days: number) {
  const date = parseDate(end)
  date.setDate(date.getDate() - days + 1)
  return toIsoDate(date)
}

function PeriodSummary({ report }: Pick<Props, 'report'>) {
  const { opening_balance, cash_in, cash_out, net_change, closing } = report
  const { currency, balance, first_shortfall_on, oversold } = closing
  const figures = [
    { label: 'Opening', value: opening_balance },
    { label: 'Cash in', value: cash_in },
    { label: 'Cash out', value: '-' + cash_out },
  ]
  return (
    <div className="grid overflow-hidden rounded-xl border border-slate-200 bg-white tabular-nums wrap-anywhere md:grid-cols-[5fr_7fr]">
      <div
        className={
          SUMMARY_BACKGROUND +
          ' grid content-center gap-1 px-5 py-4 text-sm text-slate-200 sm:px-7 sm:py-6'
        }
      >
        <h2 className="font-medium">
          {currency} {first_shortfall_on || oversold ? 'net movement' : 'closing balance'}
        </h2>
        <p className="text-3xl font-semibold tracking-tight text-white lg:text-4xl">
          {formatCurrency(balance, currency)}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-2">
          <span className="rounded bg-white/10 px-2 py-1 font-semibold text-white">
            {formatProfit(net_change, currency)}
          </span>
          Net change
        </p>
      </div>
      <dl className="grid min-w-0 content-center gap-2 p-4 sm:gap-3 sm:p-6 lg:flex lg:flex-wrap lg:gap-4">
        {figures.map(({ label, value }, i) => (
          <div
            key={label}
            className="flex flex-wrap items-center justify-between gap-x-2 text-sm lg:block lg:grow"
          >
            <dt className="text-slate-600">{label}</dt>
            <dd
              className={
                'font-semibold sm:text-base lg:mt-1 lg:text-lg xl:text-xl ' +
                (i ? profitColour(value) : '')
              }
            >
              {i ? formatProfit(value, currency) : formatCurrency(value, currency)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function DailyBalances({ cash, report, onReview, label }: Props & { label: string }) {
  const {
    points,
    closing: { currency },
  } = report
  const compact = useMediaQuery('(width < 48rem)')
  const selected = cash.view === 'Balance history' && cash.selectedDay
  const initialIndex = selected
    ? points.findIndex((point) => point.date === selected && point.entries > 0)
    : -1
  const previousAction = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!cash.isRefreshing) previousAction.current?.focus()
  }, [cash.isRefreshing])

  function activity(i: number) {
    const { date, entries } = points[i]
    return entries ? (
      <button
        ref={i === initialIndex ? previousAction : undefined}
        type="button"
        className={TEXT_LINK + ' min-h-11 scroll-mt-6 md:min-h-8'}
        aria-label={'View activity on ' + formatDate(date)}
        onClick={() => onReview(currency, date, date)}
        disabled={cash.isRefreshing}
      >
        View activity
      </button>
    ) : (
      <span className="text-slate-600">Carried forward</span>
    )
  }

  function day(i: number) {
    const { date, entries, change, balance } = points[i]
    return (
      <div className="space-y-2 py-3 tabular-nums wrap-anywhere">
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
          <div>
            <time dateTime={date} className="font-semibold">
              {formatDate(date)}
            </time>
            <p className="text-xs text-slate-600">{formatCount(entries, 'entry', 'entries')}</p>
          </div>
          {activity(i)}
        </div>
        <dl className="grid grid-cols-2 gap-2">
          <div>
            <dt className="text-xs text-slate-600">Net change</dt>
            <dd className={'font-medium ' + profitColour(change)}>
              {formatProfit(change, currency)}
            </dd>
          </div>
          <div className="text-right">
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className="font-semibold">{formatCurrency(balance, currency)}</dd>
          </div>
        </dl>
      </div>
    )
  }

  const columns: Column<number>[] = [
    { header: 'Date', className: 'whitespace-nowrap', render: (i) => formatDate(points[i].date) },
    {
      header: 'Net change',
      align: 'right',
      render: (i) => formatProfit(points[i].change, currency),
    },
    { header: label, align: 'right', render: (i) => formatCurrency(points[i].balance, currency) },
    { header: 'Entries', align: 'right', render: (i) => points[i].entries },
    { header: 'Activity', className: 'whitespace-nowrap', render: activity },
  ]
  return (
    <ChartFigures
      label={label + ' by date in ' + currency}
      count={points.length}
      initialIndex={initialIndex}
      newestFirst
      columns={columns}
      renderItem={compact ? day : undefined}
    />
  )
}

export default function BalanceHistory({ cash, report, onReview }: Props) {
  const { points, as_of, closing } = report
  const { currency } = closing
  const { isRefreshing, filters, filter } = cash
  const label = closing.first_shortfall_on || closing.oversold ? 'Net movement' : 'Closing balance'
  const series = label + ' by date in ' + currency
  const start = points[0]?.date
  const period = !start
    ? 'Through ' + formatDate(as_of)
    : start === as_of
      ? formatDate(as_of)
      : formatDate(start) + ' – ' + formatDate(as_of)
  const ranges = [
    { name: '30D', from: startDate(as_of, 30) },
    { name: '90D', from: startDate(as_of, 90) },
    { name: 'YTD', from: as_of.slice(0, 4) + '-01-01' },
    { name: 'All', from: '' },
  ]
  return (
    <>
      {!isRefreshing && <CashWarnings totals={closing} onReview={onReview} />}
      {points.length > 0 && (
        <div aria-busy={isRefreshing}>
          <PeriodSummary report={report} />
        </div>
      )}
      <section
        aria-busy={isRefreshing}
        className="min-w-0 rounded-xl border border-slate-200 bg-white px-4 pt-5 pb-2 sm:px-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Balance history</h2>
            <p className="text-sm text-slate-600" role="status">
              {isRefreshing ? 'Updating…' : period}
            </p>
          </div>
          <div
            role="group"
            aria-label="History range"
            className="inline-flex rounded-lg bg-slate-100 p-1 text-sm font-medium"
          >
            {ranges.map(({ name, from }) => (
              <button
                key={name}
                type="button"
                aria-pressed={filters.dateFrom === from}
                className={
                  'rounded-md px-3 py-1.5 text-slate-600 hover:text-slate-900 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm max-sm:min-h-11 ' +
                  FOCUS_OUTLINE
                }
                onClick={() => filter({ dateFrom: from })}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        {points.length ? (
          <>
            <TimeSeriesChart
              label={series}
              dates={points.map((point) => point.date)}
              lines={[
                {
                  name: label + ' (' + currency + ')',
                  values: points.map((point) => Number(point.balance)),
                  colour: CHART_COLOURS.primary,
                  step: 'end',
                },
              ]}
              formatValue={(value) => formatCurrency(value, currency)}
              formatAxisValue={(value) => formatCompactCurrency(value, currency)}
              hasDataTable
            />
            <p className="mt-3 text-sm text-slate-600">
              {points.some((point) => point.entries)
                ? 'Each close includes all transfers, trades and income. Open the chart data to review a day’s activity.'
                : 'No entries in this period. The opening amount carries forward.'}
            </p>
            <DailyBalances
              key={currency + points[0].date + as_of}
              label={label}
              report={report}
              cash={cash}
              onReview={onReview}
            />
          </>
        ) : (
          <p className="border-t border-slate-200 py-10 text-center text-sm text-slate-600">
            No {currency} activity through {formatDate(as_of)}. Choose another currency or end date.
          </p>
        )}
      </section>
    </>
  )
}
