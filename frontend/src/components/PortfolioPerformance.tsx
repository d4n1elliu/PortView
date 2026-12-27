import { useCallback, useMemo, useState } from 'react'

import { getPortfolioPerformance } from '../api/portfolio'
import type {
  PerformancePeriod,
  PeriodReturn,
  PortfolioPerformance as Performance,
  ReturnBasis,
  ReturnAttribution,
} from '../api/types'
import { useApiQuery } from '../hooks/useApiQuery'
import { CHART_COLOURS } from '../lib/chartStyle'
import { formatCurrency, formatDate, formatSignedPercent, formatPoints } from '../lib/format'
import { PERIOD_LABELS, excessReturn, returnSeries } from '../lib/performance'
import { profitColour } from '../lib/profit'
import { FOCUS_OUTLINE, MUTED_TEXT } from '../lib/styles'
import Alert from './ui/Alert'
import Card from './ui/Card'
import LoadState from './ui/LoadState'
import PeriodPicker from './PeriodPicker'
import PortfolioRisk from './PortfolioRisk'
import ReturnContributions from './ReturnContributions'
import type { Grouping } from './ReturnContributions'
import TimeSeriesChart from './ui/TimeSeriesChart'
import type { TimeSeriesLine } from './ui/TimeSeriesChart'

const views = ['Returns', 'Risk & drawdown', 'Contributions'] as const
const labels = { price: 'Price return', total: 'Total return' }

function PortfolioPerformance({
  currency,
  openRisk = false,
}: {
  currency: string
  openRisk?: boolean
}) {
  const [view, setView] = useState<(typeof views)[number]>(openRisk ? 'Risk & drawdown' : 'Returns')
  const [group, setGroup] = useState<Grouping>('Holding')
  const [basis, setBasis] = useState<ReturnBasis>(openRisk ? 'total' : 'price')
  const [selected, setSelected] = useState<PerformancePeriod>('inception')
  const load = useCallback((signal: AbortSignal) => getPortfolioPerformance(basis, signal), [basis])
  const { state, reload } = useApiQuery(load)
  const performance = state.status === 'loaded' ? state.data : null
  const period =
    performance?.periods.find((p) => p.period === selected && p.portfolio_return !== null) ??
    performance?.periods.find((p) => p.period === 'inception')
  const current = period?.period ?? 'inception'
  const reportingCurrency = performance?.currency ?? currency
  const total = basis === 'total'
  const pending = Number(performance?.pending_income ?? 0)
  const excluded = Number(performance?.excluded_income ?? 0)

  return (
    <Card
      title="Performance"
      aside={
        <div className="flex flex-wrap items-center gap-3">
          {performance?.as_of && <span>As at {formatDate(performance.as_of)}</span>}
          <div
            role="group"
            aria-label="Return type"
            className="inline-flex rounded-lg bg-slate-100 p-1"
          >
            {(['price', 'total'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === basis}
                onClick={() => setBasis(option)}
                className={
                  'rounded-md px-3 py-1.5 font-medium ' +
                  FOCUS_OUTLINE +
                  (option === basis
                    ? ' bg-white text-slate-900 shadow-sm'
                    : ' hover:text-slate-900')
                }
              >
                {labels[option]}
              </button>
            ))}
          </div>
        </div>
      }
    >
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading performance…"
        emptyText="There is no price history to calculate returns for these trades."
        isEmpty={(loaded) => loaded.growth.length === 0}
      >
        {(loaded) => (
          <div className="space-y-4">
            <PeriodPicker
              periods={loaded.periods}
              benchmark={view === 'Returns' ? loaded.benchmark : null}
              selected={current}
              onSelect={setSelected}
            />
            <div
              role="group"
              aria-label="Performance view"
              className="flex gap-2 border-b border-slate-200 text-xs font-medium sm:gap-5 sm:text-sm"
            >
              {views.map((name) => {
                const active = name === view
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setView(name)}
                    className={
                      'border-b-2 py-2 ' +
                      FOCUS_OUTLINE +
                      (active
                        ? ' border-blue-600 text-blue-700'
                        : ' border-transparent text-slate-600 hover:text-slate-900')
                    }
                  >
                    {name}
                  </button>
                )
              })}
            </div>
            {view === 'Contributions' && period ? (
              <ReturnContributions
                basis={basis}
                period={period}
                asOf={loaded.as_of}
                group={group}
                onGroup={setGroup}
              />
            ) : view === 'Risk & drawdown' ? (
              <PortfolioRisk basis={basis} period={current} />
            ) : (
              <Returns
                performance={loaded}
                currency={reportingCurrency}
                total={total}
                period={period}
              />
            )}
          </div>
        )}
      </LoadState>
      {total && (pending > 0 || excluded > 0) && (
        <div className="mt-3">
          <Alert variant="warning">
            {pending > 0 && (
              <p>
                {formatCurrency(pending, reportingCurrency)} in income is waiting for the next
                valuation.
              </p>
            )}
            {excluded > 0 && (
              <p>
                {formatCurrency(excluded, reportingCurrency)} in income falls outside the available
                price history and is excluded.
              </p>
            )}
          </Alert>
        </div>
      )}
    </Card>
  )
}

interface ReturnsProps {
  performance: Performance
  total: boolean
  currency: string
  period: PeriodReturn | undefined
}

function Returns({ performance, total, currency, period }: ReturnsProps) {
  const { benchmark, growth } = performance
  const { dates, lines } = useMemo(() => {
    const series = returnSeries(growth, period)
    const lines: TimeSeriesLine[] = [
      {
        name: 'Portfolio',
        values: series.returns,
        colour: CHART_COLOURS.primary,
      },
    ]
    if (benchmark && series.benchmarkReturns.length && period?.benchmark_return != null) {
      lines.push({
        name: benchmark,
        values: series.benchmarkReturns,
        colour: CHART_COLOURS.reference,
        dashed: true,
      })
    }
    return { dates: series.dates, lines }
  }, [growth, benchmark, period])
  const current = period?.period ?? 'inception'
  const detail = performance.attribution?.[current]
  const excess = excessReturn(period)

  return (
    <div className="space-y-4">
      {total && detail && period?.portfolio_return != null && (
        <Breakdown detail={detail} currency={currency} total={period.portfolio_return} />
      )}
      <TimeSeriesChart
        label={
          'Portfolio return, ' +
          (total ? 'including income' : 'price only') +
          ', ' +
          PERIOD_LABELS[current].toLowerCase()
        }
        dates={dates}
        lines={lines}
        formatValue={formatSignedPercent}
        formatAxisValue={formatSignedPercent}
      />
      <div className={MUTED_TEXT + ' space-y-1'}>
        {total ? (
          <p>
            Net dividends and distributions count at the first valuation on or after payment. Income
            contribution includes compounding and is shown in percentage points (pp).
          </p>
        ) : (
          <p>
            Price return excludes dividends and distributions. Select Total return to include
            recorded income.
          </p>
        )}
        {benchmark && excess !== null ? (
          <p>
            Portfolio versus {benchmark} · {formatPoints(excess)}.
            {total && ' The benchmark uses distribution-adjusted prices.'}
          </p>
        ) : (
          total && (
            <p>
              Benchmark comparison unavailable for this period. Adjusted prices must cover every
              valuation date.
            </p>
          )
        )}
        <p>
          Time-weighted returns account for purchases and sales. They exclude idle cash, deposits
          and withdrawals. Each position enters at its first available close. Later gaps use its
          last known close.
        </p>
      </div>
    </div>
  )
}

function Breakdown({
  detail,
  currency,
  total,
}: {
  detail: ReturnAttribution
  currency: string
  total: string
}) {
  const rows = [
    ['Price return', formatSignedPercent(Number(detail.price_return))],
    ['Income contribution', formatPoints(Number(detail.income_contribution))],
    ['Net income', formatCurrency(detail.cash_income, currency)],
    ['Total return', formatSignedPercent(Number(total))],
  ]
  return (
    <dl
      aria-label="Return breakdown"
      className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 px-4 py-3 sm:grid-cols-4"
    >
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-slate-600">{label}</dt>
          <dd
            className={
              'mt-1 text-base font-semibold tabular-nums wrap-anywhere ' +
              (label === 'Total return' ? profitColour(total) : '')
            }
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export default PortfolioPerformance
