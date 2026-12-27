import { Link } from 'react-router'

import Alert from '../../components/ui/Alert'
import type { QueryState } from '../../hooks/useApiQuery'
import { formatCount } from '../../lib/format'
import { TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import type { WatchlistItem } from './api'

export default function WatchlistHighlights({ state }: { state: QueryState<WatchlistItem[]> }) {
  if (state.status === 'loading') return null
  if (state.status === 'error') {
    return (
      <Link className={TEXT_LINK + ' text-sm'} to={ROUTES.watchlist}>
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
        <Link to={ROUTES.watchlist + '?status=reached'} className={TEXT_LINK}>
          View reached targets
        </Link>
      </div>
    </Alert>
  )
}
