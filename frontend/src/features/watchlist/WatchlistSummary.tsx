import EyeIcon from '../../components/ui/EyeIcon'
import { formatCount } from '../../lib/format'
import type { WatchlistItem } from './api'
import { filters, matches, type WatchlistFilter } from './filters'

const icons = {
  reached: { tone: 'bg-emerald-50 text-emerald-700', path: 'M5 12.5 10 17 19 7' },
  pending: {
    tone: 'bg-blue-50 text-blue-700',
    path: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Zm0 4a5 5 0 1 0 0 10 5 5 0 1 0 0-10Zm0 5h.01',
  },
  watching: { tone: 'bg-slate-100 text-slate-600', path: '' },
  review: { tone: 'bg-amber-50 text-amber-800', path: 'M12 3 2 20h20L12 3Zm0 6v5m0 3h.01' },
}

interface Props {
  items: WatchlistItem[]
  active: WatchlistFilter
  onChange: (key: WatchlistFilter) => void
}

export default function WatchlistSummary({ items, active, onChange }: Props) {
  const current = items.filter((item) => item.price_status === 'current').length
  return (
    <div
      role="group"
      aria-label="Filter watchlist"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-200 shadow-sm ring-1 ring-slate-200 max-sm:mb-4 md:grid-cols-3 lg:grid-cols-[1.2fr_repeat(4,1fr)]"
    >
      {filters.map(({ key, label }) => {
        const count = items.filter((item) => matches(item, key)).length
        const selected = key === active
        const primary = key === 'all'
        const style = primary
          ? 'col-span-2 bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 text-slate-200 hover:from-slate-800 focus-visible:outline-white md:col-span-1 md:row-span-2 lg:row-span-1'
          : selected
            ? 'bg-blue-50 text-blue-900'
            : 'bg-white text-slate-600 hover:bg-slate-50'
        return (
          <button
            key={key}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(key)}
            className={
              'relative flex min-h-12 min-w-0 cursor-pointer gap-2 px-3 py-2 text-left text-sm font-medium focus-visible:-outline-offset-4 max-sm:items-center max-sm:justify-between sm:flex-col sm:justify-center sm:gap-1 sm:px-5 sm:py-4 lg:py-5 ' +
              style
            }
          >
            <span className="max-[23rem]:text-xs">{label}</span>{' '}
            <span
              className={
                'flex flex-wrap items-center justify-between gap-1 sm:w-full ' +
                (primary ? 'max-sm:flex-1' : '')
              }
            >
              <span
                className={
                  'text-xl font-semibold tracking-tight tabular-nums sm:text-2xl ' +
                  (primary ? 'text-white sm:text-3xl' : 'text-slate-900')
                }
              >
                {count}
              </span>{' '}
              {primary ? (
                <span className="text-xs font-normal text-slate-300">
                  {formatCount(current, 'current price', 'current prices')}
                </span>
              ) : (
                <span
                  className={
                    'hidden size-8 place-items-center rounded-lg sm:grid ' + icons[key].tone
                  }
                  aria-hidden="true"
                >
                  {key === 'watching' ? (
                    <EyeIcon crossedOut={false} />
                  ) : (
                    <svg
                      viewBox="0 0 24 24"
                      className="size-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d={icons[key].path} />
                    </svg>
                  )}
                </span>
              )}
            </span>
            {selected && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600" />}
          </button>
        )
      })}
    </div>
  )
}
