import { formatPercent } from '../../lib/format'
import { SUMMARY_BACKGROUND } from '../../lib/styles'
import { VIEWS, type catalogueResults, type CatalogueStatus } from './catalogue'

const indicators = {
  current: { tone: 'bg-emerald-50 text-emerald-700', path: 'M5 12 10 17 19 7' },
  stale: {
    tone: 'bg-amber-50 text-amber-800',
    path: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Zm0 5v4l3 2',
  },
  missing: { tone: 'bg-red-50 text-red-700', path: 'M12 3 2 20h20L12 3Zm0 6v5m0 3h.01' },
  archived: { tone: 'bg-slate-100 text-slate-600', path: 'M3 4h18v4H3zM5 8v12h14V8m-9 4h4' },
}

interface Props {
  counts: ReturnType<typeof catalogueResults>['counts']
  status: CatalogueStatus
  onChange: (status: CatalogueStatus) => void
}

const TILE =
  'relative min-w-0 cursor-pointer px-3 py-3 text-left text-sm font-medium tabular-nums focus-visible:-outline-offset-4 sm:px-5 sm:py-4 lg:py-5'
const SELECTED = 'absolute inset-x-0 bottom-0 h-0.5 bg-blue-600'

export default function CatalogueSummary({ counts, status, onChange }: Props) {
  const fraction = counts.active ? counts.current / counts.active : 0

  return (
    <div
      role="group"
      aria-label="Price coverage"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-200 shadow-sm ring-1 ring-slate-200 sm:grid-cols-3 lg:grid-cols-[1.4fr_repeat(4,1fr)]"
    >
      <button
        type="button"
        aria-pressed={status === 'active'}
        onClick={() => onChange('active')}
        className={
          TILE +
          ' ' +
          SUMMARY_BACKGROUND +
          ' col-span-2 grid items-center gap-1 text-slate-200 hover:from-slate-800 focus-visible:outline-white max-sm:grid-cols-2 sm:col-span-1 sm:row-span-2 lg:row-span-1'
        }
      >
        <span>{VIEWS.active}</span>
        <span className="flex flex-wrap items-baseline justify-between gap-x-2 max-sm:contents">
          <span className="text-2xl font-semibold tracking-tight text-white max-sm:row-start-2 sm:text-3xl">
            {counts.active}
          </span>
          <span className="text-xs font-normal text-slate-200 max-sm:text-right">
            {counts.active ? formatPercent(fraction) + ' current' : 'No active prices'}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="block h-1.5 overflow-hidden rounded-full bg-slate-600 sm:mt-1"
        >
          <span
            className="block h-full rounded-full bg-emerald-400"
            style={{ width: fraction * 100 + '%' }}
          />
        </span>
        {status === 'active' && <span className={SELECTED} />}
      </button>
      {(Object.keys(indicators) as (keyof typeof indicators)[]).map((key) => {
        const { tone, path } = indicators[key]
        const selected = status === key
        return (
          <button
            key={key}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(key)}
            className={
              TILE +
              ' flex items-center justify-between gap-1 sm:flex-col sm:items-start sm:justify-center ' +
              (selected ? 'bg-blue-50 text-blue-900' : 'bg-white text-slate-600 hover:bg-slate-50')
            }
          >
            <span className="max-[23rem]:text-xs">{VIEWS[key]}</span>
            <span className="flex items-center justify-between gap-1 sm:w-full">
              <span className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
                {counts[key]}
              </span>
              <span
                className={'hidden size-8 place-items-center rounded-lg sm:grid ' + tone}
                aria-hidden="true"
              >
                <svg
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
            </span>
            {selected && <span className={SELECTED} />}
          </button>
        )
      })}
    </div>
  )
}
