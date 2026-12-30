import { SUMMARY_BACKGROUND } from '../../lib/styles'

const layouts = {
  dashboard: 'min-h-110 max-md:grid-rows-[14rem_1fr] md:min-h-59 md:grid-cols-[5fr_6fr]',
  holdings:
    'min-h-64 sm:min-h-70 md:min-h-40 md:grid-cols-[1fr_2fr] lg:min-h-30 lg:grid-cols-[1fr_3fr]',
  trades: 'min-h-50 sm:min-h-71 lg:min-h-41 lg:grid-cols-[5fr_7fr]',
  income: 'min-h-70 max-sm:mb-4 sm:min-h-80 lg:min-h-43 lg:grid-cols-[5fr_7fr]',
  cash: 'min-h-80 md:min-h-48 md:grid-cols-[5fr_7fr]',
}

export default function SummaryLoading({
  section,
  label = section,
}: {
  section: keyof typeof layouts
  label?: string
}) {
  return (
    <div
      role="status"
      className={`grid min-w-0 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 ${layouts[section]}`}
    >
      <div
        className={
          SUMMARY_BACKGROUND + ' flex min-w-0 flex-col justify-center gap-2 px-5 py-4 sm:px-6'
        }
      >
        <p className="text-sm font-medium text-slate-200">Loading {label}…</p>
        <div aria-hidden="true" className="h-6 w-1/2 max-w-36 rounded bg-white/15" />
        <div aria-hidden="true" className="h-2 w-3/4 max-w-52 rounded bg-white/10" />
      </div>
      <div
        aria-hidden="true"
        className={
          'grid grid-cols-2 gap-px bg-slate-100' + (section === 'holdings' ? ' lg:grid-cols-4' : '')
        }
      >
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="grid content-center gap-2 bg-white px-4 py-2 sm:px-6">
            <div className="h-2 w-1/2 max-w-28 rounded bg-slate-100" />
            <div className="h-4 w-3/4 max-w-40 rounded bg-slate-200 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  )
}
