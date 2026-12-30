import { Link } from 'react-router'

import Alert from '../../components/ui/Alert'
import type { QueryState } from '../../hooks/useApiQuery'
import { formatCount } from '../../lib/format'
import { ACTION_BUTTON } from '../../lib/styles'
import { ROUTES } from '../../routes'
import type { WatchlistItem } from './api'

export default function WatchlistHighlights({ state }: { state: QueryState<WatchlistItem[]> }) {
  if (state.status === 'loading')
    return (
      <div
        aria-hidden="true"
        className="flex min-h-25 items-center rounded-lg border border-slate-200 bg-white px-4 sm:min-h-14"
      >
        <div className="h-3 w-1/3 rounded bg-slate-100" />
      </div>
    )
  if (state.status === 'error') {
    return (
      <Link className={ACTION_BUTTON} to={ROUTES.watchlist}>
        Price targets unavailable. Check watchlist
      </Link>
    )
  }
  const reached = state.data.filter((item) => item.status === 'reached')
  if (!reached.length) return null
  return (
    <Alert variant="success">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>{formatCount(reached.length, 'price target', 'price targets')} reached</strong>
          {' · '}
          {reached
            .slice(0, 4)
            .map((item) => item.ticker)
            .join(', ')}
          {reached.length > 4 && ' and ' + (reached.length - 4) + ' more'}
        </span>
        <Link to={ROUTES.watchlist + '?status=reached'} className={ACTION_BUTTON}>
          View reached targets
        </Link>
      </div>
    </Alert>
  )
}
