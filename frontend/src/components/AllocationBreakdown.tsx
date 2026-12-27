import type { AllocationReport, AllocationRow } from '../api/allocation'
import { formatCurrency, formatDate, formatPoints, formatQuantity, NO_VALUE } from '../lib/format'
import Card from './ui/Card'
import TickerLink from './TickerLink'

function percent(value: string | null) {
  return value === null ? NO_VALUE : formatQuantity(value) + '%'
}

function Weights({ row }: { row: AllocationRow }) {
  return (
    <div aria-hidden="true" className="relative h-2 rounded-full bg-slate-100">
      {row.weight_pct !== null && (
        <div
          className="h-full rounded-full bg-teal-600"
          style={{ width: percent(row.weight_pct) }}
        />
      )}
      {row.target_pct !== null && (
        <div
          className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 bg-slate-900"
          style={{ left: percent(row.target_pct) }}
        />
      )}
    </div>
  )
}

const columns = 'grid items-center gap-3 md:grid-cols-[1.4fr_1fr_2fr_0.7fr_0.7fr_0.85fr]'

export default function AllocationBreakdown({ report }: { report: AllocationReport }) {
  const { plan, rows } = report
  return (
    <Card title="Portfolio weights" aside={'As of ' + formatDate(report.as_of)} padded={false}>
      <p className="px-6 pb-4 text-sm text-slate-600">
        Bars show current weights including cash. Markers show targets. Drift alerts start at{' '}
        {formatQuantity(plan.drift_limit_pp)} percentage points. Securities over{' '}
        {percent(plan.concentration_limit_pct)} are flagged as concentrated.
      </p>
      <div
        aria-hidden="true"
        className={
          columns +
          ' hidden bg-slate-50 px-6 py-2 text-right text-xs font-medium text-slate-600 md:grid'
        }
      >
        <span className="text-left">Position</span>
        <span>Value</span>
        <span />
        <span>Current</span>
        <span>Target</span>
        <span>Drift</span>
      </div>
      <ul className="divide-y divide-slate-100 text-sm tabular-nums">
        {rows.map((row) => (
          <li key={row.ticker ?? '$cash'} className={columns + ' grid-cols-3 px-6 py-4'}>
            <div className="col-span-2 md:col-span-1">
              <div className="flex flex-wrap items-center gap-2">
                {row.ticker ? (
                  <TickerLink ticker={row.ticker} />
                ) : (
                  <span className="font-medium">Cash</span>
                )}
                {row.concentrated && (
                  <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
                    Concentrated
                  </span>
                )}
              </div>
              {row.ticker && (
                <div className="mt-1 text-xs text-slate-500">
                  {row.price_status === 'missing'
                    ? 'Missing price'
                    : row.price_date && (
                        <>
                          {row.price_status === 'stale' && 'Stale · '}
                          {formatDate(row.price_date)}
                        </>
                      )}
                </div>
              )}
            </div>
            <div className="text-right">
              <span className="sr-only">Value </span>
              {row.value === null ? NO_VALUE : formatCurrency(row.value, plan.currency)}
            </div>
            <div className="col-span-3 md:col-span-1 md:mx-3">
              <Weights row={row} />
            </div>
            <div className="md:text-right">
              <span className="block text-xs text-slate-500 md:sr-only">Current </span>
              {percent(row.weight_pct)}
            </div>
            <div className="text-center md:text-right">
              <span className="block text-xs text-slate-500 md:sr-only">Target </span>
              {percent(row.target_pct)}
            </div>
            <div className="text-right">
              <span className="block text-xs text-slate-500 md:sr-only">Drift </span>
              <span
                className={
                  row.outside_limit
                    ? 'rounded bg-amber-50 px-1 py-0.5 font-medium text-amber-900'
                    : ''
                }
              >
                {row.outside_limit && <span className="sr-only">Drift alert </span>}
                {row.drift_pp === null ? NO_VALUE : formatPoints(Number(row.drift_pp) / 100)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}
