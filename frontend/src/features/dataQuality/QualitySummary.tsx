import { formatCount } from '../../lib/format'
import { SUMMARY_BACKGROUND } from '../../lib/styles'
import type { QualityReport } from './api'
import type { Priority } from './review'

const priorities = [
  {
    name: 'Critical',
    label: 'Critical',
    tone: 'bg-red-50 text-red-700',
    path: 'M12 3 2 20h20L12 3Zm0 6v5m0 3h.01',
  },
  {
    name: 'Warning',
    label: 'Warnings',
    tone: 'bg-amber-50 text-amber-800',
    path: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Zm0 5v4l3 2',
  },
] as const

interface Props {
  report: QualityReport
  totals: Record<Priority, number>
  priority?: Priority
  onChange: (priority?: Priority) => void
}

export default function QualitySummary({ report, totals, priority, onChange }: Props) {
  const { issues, trade_count, open_positions, currencies } = report
  const coverage = (
    <p className="flex flex-wrap gap-x-1.5 gap-y-1 text-xs sm:text-sm">
      <span>{formatCount(trade_count, 'trade', 'trades')}</span>
      <span>· {formatCount(open_positions, 'open position', 'open positions')}</span>
      <span>· {formatCount(currencies.length, 'currency', 'currencies')}</span>
    </p>
  )

  if (!issues.length) {
    return (
      <section className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm sm:gap-4 sm:p-6">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12 10 17 19 7" />
          </svg>
        </span>
        <div className="space-y-1.5 text-slate-600">
          <h2 className="text-lg font-semibold text-slate-900">No issues found in these checks</h2>
          {coverage}
          <p className="leading-relaxed">
            {trade_count
              ? 'No cash shortfalls or oversold positions found. Each trading currency has a recorded deposit. '
              : 'Cash checks passed. Trade checks begin with your first trade. '}
            {open_positions
              ? 'All open positions have current closing prices.'
              : 'No open positions need prices.'}
          </p>
        </div>
      </section>
    )
  }

  return (
    <div
      role="group"
      aria-label="Portfolio issues by priority"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-200 text-sm ring-1 ring-slate-200 md:grid-cols-[2fr_1fr_1fr]"
    >
      <div
        className={
          SUMMARY_BACKGROUND +
          ' col-span-2 grid content-center gap-1.5 px-4 py-5 text-slate-200 sm:px-6 md:col-span-1'
        }
      >
        <h2 className="text-2xl font-semibold tracking-tight text-white">
          {formatCount(issues.length, 'issue', 'issues')} to review
        </h2>
        {coverage}
      </div>
      {priorities.map(({ name, label, tone, path }) => {
        const selected = name === priority
        return (
          <button
            type="button"
            key={name}
            aria-pressed={selected}
            onClick={() => onChange(selected ? undefined : name)}
            className={
              'flex min-w-0 cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left focus-visible:-outline-offset-4 sm:px-6 sm:py-5 ' +
              (selected
                ? 'bg-blue-50 text-blue-900 shadow-[inset_0_-3px_var(--color-blue-600)]'
                : 'bg-white text-slate-600 hover:bg-slate-50')
            }
          >
            <span className="flex min-w-0 flex-col gap-0.5 font-medium">
              {label}{' '}
              <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {totals[name]}
              </span>
            </span>
            <span
              className={
                'grid size-9 shrink-0 place-items-center rounded-lg max-[24rem]:hidden ' + tone
              }
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={path} />
              </svg>
            </span>
          </button>
        )
      })}
    </div>
  )
}
