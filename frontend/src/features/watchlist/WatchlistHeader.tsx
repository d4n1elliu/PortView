import { Link } from 'react-router'

import Button from '../../components/ui/Button'
import { ROUTES } from '../../routes'

interface Props {
  unread?: number
  refreshing?: boolean
  onRefresh?: () => void
  onAdd?: () => void
}

export default function WatchlistHeader({ unread = 0, refreshing, onRefresh, onAdd }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-3 max-sm:mb-4">
      <h1 className="mr-auto text-2xl font-semibold">Watchlist</h1>
      {onRefresh && (
        <>
          <div className="flex flex-wrap items-center gap-2 max-sm:order-last max-sm:w-full max-sm:justify-between">
            <div className="inline-flex items-center rounded-md border border-slate-300 bg-white text-sm font-medium">
              <Link
                to={ROUTES.priceAlerts}
                className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 py-2 hover:bg-slate-50 sm:min-h-0"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="hidden size-4 sm:block"
                >
                  <path d="M2 3v5h5M2.5 8a7.5 7.5 0 1 1 .7 5.5M10 6v4l3 2" />
                </svg>
                Alert history
              </Link>
              {unread > 0 && (
                <Link
                  to={ROUTES.priceAlerts + '?unread=1'}
                  className="inline-flex min-h-11 items-center rounded-r-md border-l border-blue-200 bg-blue-50 px-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 sm:min-h-9"
                >
                  {unread} unread
                </Link>
              )}
            </div>
            <button
              type="button"
              className="grid size-11 shrink-0 place-items-center rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 sm:size-10"
              aria-label={refreshing ? 'Refreshing…' : 'Refresh'}
              title="Refresh"
              disabled={refreshing}
              onClick={onRefresh}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={refreshing ? 'size-4 motion-safe:animate-spin' : 'size-4'}
              >
                <path d="M17 2v5h-5M3 18v-5h5M17 7A7.5 7.5 0 0 0 3 8M3 13a7.5 7.5 0 0 0 14-1" />
              </svg>
            </button>
          </div>
          <Button
            className="inline-flex items-center gap-2"
            disabled={!onAdd || refreshing}
            aria-haspopup="dialog"
            onClick={onAdd}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="size-4"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            >
              <path d="M8 2v12M2 8h12" />
            </svg>
            Add security
          </Button>
        </>
      )}
    </div>
  )
}
