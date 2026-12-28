import { Link } from 'react-router'

import ActionIcon from '../../components/ui/ActionIcon'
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
            <div className="inline-flex min-h-11 rounded-lg border border-slate-300 bg-white text-sm font-medium sm:min-h-10">
              <Link
                to={ROUTES.priceAlerts}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-slate-50"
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
                  className="inline-flex items-center rounded-r-lg border-l border-blue-200 bg-blue-50 px-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  {unread} unread
                </Link>
              )}
            </div>
            <Button
              variant="secondary"
              iconOnly
              aria-label={refreshing ? 'Refreshing…' : 'Refresh'}
              title="Refresh"
              disabled={refreshing}
              onClick={onRefresh}
            >
              <ActionIcon name="refresh" className={refreshing ? 'motion-safe:animate-spin' : ''} />
            </Button>
          </div>
          <Button disabled={!onAdd || refreshing} aria-haspopup="dialog" onClick={onAdd}>
            <ActionIcon name="add" />
            Add security
          </Button>
        </>
      )}
    </div>
  )
}
