import { useCallback } from 'react'

import { getPortfolioRisk } from '../api/portfolio'
import type { PerformancePeriod, ReturnBasis, RiskMetrics, RiskReport } from '../api/types'
import { useApiQuery } from '../hooks/useApiQuery'
import { CHART_COLOURS } from '../lib/chartStyle'
import { formatCount, formatDate, formatPercent, NO_VALUE } from '../lib/format'
import { PERIOD_LABELS } from '../lib/performance'
import { MUTED_TEXT } from '../lib/styles'
import PriceCoverageNotice from './PriceCoverageNotice'
import LoadState from './ui/LoadState'
import TimeSeriesChart from './ui/TimeSeriesChart'
import type { TimeSeriesLine } from './ui/TimeSeriesChart'

function days(value: number) {
  return formatCount(value, 'day', 'days')
}

const measures = [
  {
    label: 'Annualised volatility',
    value: (m: RiskMetrics) =>
      m.annualised_volatility === null ? NO_VALUE : formatPercent(Number(m.annualised_volatility)),
  },
  { label: 'Maximum drawdown', value: (m: RiskMetrics) => formatPercent(Number(m.max_drawdown)) },
  {
    label: 'Current drawdown',
    value: (m: RiskMetrics) => formatPercent(Number(m.current_drawdown)),
  },
  { label: 'Days below peak', value: (m: RiskMetrics) => String(m.current_drawdown_days) },
]

function WorstDecline({ name, metrics }: { name: string; metrics: RiskMetrics }) {
  const { peak_date, trough_date, recovery_date, recovery_days, duration_days } = metrics
  if (!peak_date || !trough_date || duration_days === null) {
    return <p className="text-sm">{name} had no drawdown during this period.</p>
  }

  const stages = [
    ['Peak', formatDate(peak_date)],
    ['Trough', formatDate(trough_date)],
    ['Recovered', recovery_date ? formatDate(recovery_date) : 'Ongoing'],
    ['Trough to recovery', recovery_days === null ? NO_VALUE : days(recovery_days)],
    ['Total duration', days(duration_days) + (recovery_date ? '' : ' so far')],
  ]
  return (
    <div className="grid gap-3 text-sm sm:grid-cols-[7rem_1fr]">
      <p className="font-medium">{name}</p>
      <dl
        aria-label={name + ' maximum drawdown'}
        className="grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-3 lg:grid-cols-5"
      >
        {stages.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-1 font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function RiskDetails({ report, portfolio }: { report: RiskReport; portfolio: RiskMetrics }) {
  const { benchmark, benchmark_ticker: ticker, drawdowns, basis, period } = report
  const lines: TimeSeriesLine[] = [
    {
      name: 'Portfolio',
      values: drawdowns.map((p) => Number(p.portfolio)),
      colour: CHART_COLOURS.primary,
      shade: 'above',
    },
  ]
  if (ticker && benchmark) {
    lines.push({
      name: ticker,
      values: drawdowns.map((p) => Number(p.benchmark)),
      colour: CHART_COLOURS.reference,
      dashed: true,
    })
  }
  const markers = portfolio.trough_date
    ? [
        {
          date: portfolio.trough_date,
          value: Number(portfolio.max_drawdown),
          label:
            'Maximum drawdown · ' +
            formatDate(portfolio.trough_date) +
            ' · ' +
            formatPercent(Number(portfolio.max_drawdown)),
          colour: CHART_COLOURS.negative,
          pointsDown: true,
        },
      ]
    : []

  return (
    <div className="space-y-4">
      <dl
        aria-label="Risk summary"
        className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 px-4 py-3 sm:grid-cols-4"
      >
        {measures.map(({ label, value }) => (
          <div key={label} className="flex min-w-0 flex-col tabular-nums">
            <dt className="mb-auto text-xs text-slate-600">{label}</dt>
            <dd className="mt-1 text-xl font-semibold wrap-anywhere">{value(portfolio)}</dd>
            {ticker && benchmark && (
              <dd className="text-xs text-slate-500">
                {ticker} {value(benchmark)}
              </dd>
            )}
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Drawdown from peak</h3>
        {report.start_date && report.as_of && (
          <p className="text-xs text-slate-500">
            {formatDate(report.start_date)} – {formatDate(report.as_of)} ·{' '}
            {formatCount(report.observations, 'return', 'returns')}
          </p>
        )}
      </div>
      <TimeSeriesChart
        label={
          'Drawdown from peak, ' +
          (basis === 'total' ? 'including income' : 'price only') +
          ', ' +
          PERIOD_LABELS[period].toLowerCase()
        }
        dates={drawdowns.map((p) => p.as_of)}
        lines={lines}
        markers={markers}
        formatValue={formatPercent}
        formatAxisValue={formatPercent}
      />
      <div className="space-y-3 rounded-lg border border-slate-200 p-4">
        <h3 className="text-sm font-semibold">Largest decline and recovery</h3>
        <WorstDecline name="Portfolio" metrics={portfolio} />
        {ticker && benchmark && <WorstDecline name={ticker} metrics={benchmark} />}
      </div>
      <div className={MUTED_TEXT + ' space-y-1'}>
        {portfolio.current_drawdown_days > 0 && (
          <p>
            The portfolio has been below its {formatDate(portfolio.current_peak_date)} peak for{' '}
            {days(portfolio.current_drawdown_days)}.
          </p>
        )}
        {portfolio.annualised_volatility === null && (
          <p>
            {report.sparse_history
              ? 'Volatility is unavailable because valuations are too far apart.'
              : 'Volatility needs at least two consecutive returns from positive starting values.'}
          </p>
        )}
        {!benchmark && (
          <p>
            Benchmark risk requires a matching currency and{' '}
            {basis === 'total' ? 'an adjusted close' : 'a closing price'} on every valuation date.
          </p>
        )}
        <p>
          Drawdown measures the fall from the highest time-weighted value in the selected period.
          Recovery time runs from the trough until the previous peak is reached. Durations use
          calendar days.
        </p>
        <p>
          Volatility uses the sample standard deviation of close-to-close returns, annualised over
          252 trading days. Deposits, withdrawals and idle cash are excluded.
        </p>
      </div>
    </div>
  )
}

export default function PortfolioRisk({
  basis,
  period,
}: {
  basis: ReturnBasis
  period: PerformancePeriod
}) {
  const load = useCallback(
    (signal: AbortSignal) => getPortfolioRisk(basis, period, signal),
    [basis, period],
  )
  const { state, reload } = useApiQuery(load)
  return (
    <div className="space-y-4">
      {state.status === 'loaded' && <PriceCoverageNotice {...state.data} />}
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading risk analytics…"
        emptyText="Risk analytics need at least two valuations in the selected period."
        isEmpty={(report) => !report.portfolio}
      >
        {(report) =>
          report.portfolio && <RiskDetails report={report} portfolio={report.portfolio} />
        }
      </LoadState>
    </div>
  )
}
