import { useCallback } from 'react'
import { getReturnContributions } from '../api/portfolio'
import type {
  Contribution,
  ContributionReport,
  HoldingContribution,
  PeriodReturn,
  ReturnBasis,
} from '../api/types'
import { LOCALE } from '../config'
import { useApiQuery } from '../hooks/useApiQuery'
import { formatCurrency, formatDate, formatPoints, formatSignedPercent } from '../lib/format'
import { profitColour } from '../lib/profit'
import { FOCUS_OUTLINE, MUTED_TEXT } from '../lib/styles'
import Alert from './ui/Alert'
import LoadState from './ui/LoadState'
import TickerLink from './TickerLink'

export type Grouping = 'Holding' | 'Sector'

interface Controls {
  group: Grouping
  onGroup: (group: Grouping) => void
}

interface Props extends Controls {
  basis: ReturnBasis
  period: PeriodReturn
  asOf: string | null
}

function ContributionBar({ value, maximum }: { value: number; maximum: number }) {
  const width = maximum ? (Math.abs(value) / maximum) * 50 : 0
  return (
    <div aria-hidden="true" className="relative flex h-5 items-center rounded bg-slate-50">
      <div className="absolute left-1/2 h-full w-px bg-slate-300" />
      <div
        className={
          'absolute h-3 ' +
          (value < 0 ? 'right-1/2 rounded-l bg-red-500' : 'left-1/2 rounded-r bg-emerald-600')
        }
        style={{ width: width + '%' }}
      />
    </div>
  )
}

function points(value: number) {
  if (value !== 0 && Math.abs(value) < 0.0001) {
    return (
      (value * 100).toLocaleString(LOCALE, {
        signDisplay: 'exceptZero',
        maximumFractionDigits: 4,
      }) + ' pp'
    )
  }
  return formatPoints(value)
}

function Breakdown({ report, group, onGroup }: Controls & { report: ContributionReport }) {
  const rows: (Contribution | HoldingContribution)[] =
    group === 'Holding' ? report.holdings : report.sectors
  const maximum = rows.reduce((max, row) => Math.max(max, Math.abs(Number(row.contribution))), 0)
  const total = report.basis === 'total'
  const columns =
    'grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 ' +
    (total ? 'sm:grid-cols-[1.25fr_2fr_1fr_1fr]' : 'sm:grid-cols-[1.25fr_3fr_1fr]')
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Return by {group.toLowerCase()}</h3>
          {report.start_date && report.as_of && (
            <p className={MUTED_TEXT}>
              {formatDate(report.start_date)} – {formatDate(report.as_of)}
            </p>
          )}
        </div>
        <div
          role="group"
          aria-label="Group contributions"
          className="inline-flex rounded-lg bg-slate-100 p-1 text-sm font-medium"
        >
          {(['Holding', 'Sector'] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={group === name}
              onClick={() => onGroup(name)}
              className={
                'rounded-md px-3 py-1.5 ' +
                FOCUS_OUTLINE +
                (group === name ? ' bg-white shadow-sm' : ' text-slate-600 hover:text-slate-900')
              }
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      {report.unpriced.length > 0 && (
        <Alert variant="warning">
          Some valuations excluded holdings until their first close. Affected tickers include{' '}
          {report.unpriced.join(', ')}.
        </Alert>
      )}
      {rows.length ? (
        <div className="text-sm tabular-nums">
          <div
            className={
              columns + ' hidden border-b border-slate-200 pb-2 text-xs text-slate-500 sm:grid'
            }
            aria-hidden="true"
          >
            <span>{group}</span>
            <div className="flex justify-between">
              <span>Reduced return</span>
              <span>Added to return</span>
            </div>
            {total && <span className="text-right">Net income</span>}
            <span className="text-right">Contribution</span>
          </div>
          <ol aria-label={group + ' contributions'} className="divide-y divide-slate-100">
            {rows.map((row) => {
              const value = Number(row.contribution)
              const holding = 'ticker' in row ? row : null
              return (
                <li key={holding?.ticker ?? row.sector} className={columns + ' py-3'}>
                  <div className="min-w-0 wrap-anywhere">
                    {holding ? (
                      <>
                        <TickerLink ticker={holding.ticker} />
                        {holding.closed && (
                          <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                            Closed
                          </span>
                        )}
                        <div className="text-xs text-slate-500">{row.sector}</div>
                      </>
                    ) : (
                      <span className="font-medium">{row.sector}</span>
                    )}
                  </div>
                  <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-auto">
                    <ContributionBar value={value} maximum={maximum} />
                  </div>
                  {total && row.cash_income !== null && (
                    <div className="col-span-2 text-xs text-slate-600 sm:col-span-1 sm:text-right sm:text-sm">
                      <span className="sm:sr-only">Net income </span>
                      {formatCurrency(row.cash_income, report.currency ?? undefined)}
                    </div>
                  )}
                  <span
                    className={
                      'col-start-2 row-start-1 text-right font-semibold whitespace-nowrap sm:col-auto sm:row-auto ' +
                      profitColour(value)
                    }
                  >
                    {points(value)}
                  </span>
                </li>
              )
            })}
          </ol>
          <div className="flex justify-between gap-2 border-t border-slate-200 pt-3 font-semibold">
            <span>Portfolio {total ? 'total' : 'price'} return</span>
            <span>{formatSignedPercent(Number(report.portfolio_return))}</span>
          </div>
        </div>
      ) : (
        <p className={MUTED_TEXT}>No priced holdings contributed during this period.</p>
      )}
      <div className={MUTED_TEXT + ' space-y-1'}>
        <p>
          Each contribution shows how many percentage points (pp) the {group.toLowerCase()} added to
          or subtracted from the portfolio return. Rounding can affect the sum.
        </p>
        <p>
          {total
            ? 'Net income is already included in each contribution.'
            : 'Select Total return to include recorded income.'}{' '}
          Deposits, withdrawals and idle cash are excluded.
        </p>
        {report.carried_forward.length > 0 && (
          <p>Some valuations used earlier closes for {report.carried_forward.join(', ')}.</p>
        )}
      </div>
    </div>
  )
}

export default function ReturnContributions({ basis, period, asOf, group, onGroup }: Props) {
  const load = useCallback(
    (signal: AbortSignal) => getReturnContributions(basis, period, asOf, signal),
    [basis, period, asOf],
  )
  const { state, reload } = useApiQuery(load)
  return (
    <LoadState
      state={state}
      onRetry={reload}
      loadingText="Loading contributions…"
      emptyText="There is not enough history to calculate contributions for this period."
      isEmpty={(report) => report.portfolio_return === null}
    >
      {(report) => <Breakdown report={report} group={group} onGroup={onGroup} />}
    </LoadState>
  )
}
