import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { listSecurities } from '../api/securities'
import { getWatchlist, removeWatch, unreadPriceAlerts } from '../api/watchlist'
import type { WatchlistItem } from '../api/watchlist'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import LoadError from '../components/ui/LoadError'
import ReviewDialog from '../components/ReviewDialog'
import SearchInput from '../components/ui/SearchInput'
import WatchedSecurity from '../components/WatchedSecurity'
import WatchlistEditor from '../components/WatchlistEditor'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

const filters = {
  all: 'All',
  reached: 'Reached',
  pending: 'Pending',
  watching: 'Watching',
  review: 'Needs attention',
}

function matches(item: WatchlistItem, filter: string) {
  if (filter === 'all') return true
  if (filter === 'review') return item.status === 'review' || item.price_status !== 'current'
  return item.status === filter
}

async function loadWatchlist(signal: AbortSignal) {
  const [items, securities] = await Promise.all([getWatchlist(signal), listSecurities(signal)])
  const watched = new Set(items.map((item) => item.ticker))
  return { items, available: securities.filter((s) => !watched.has(s.ticker)) }
}

export default function WatchlistPage() {
  const { state, reload, isRefreshing } = useApiQuery(loadWatchlist, { keepPreviousData: true })
  const alerts = useApiQuery(unreadPriceAlerts)
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const [removing, setRemoving] = useState<WatchlistItem>()
  const [adding, setAdding] = useState(false)
  const requested = params.get('status') ?? ''
  const filter = Object.hasOwn(filters, requested) ? requested : 'all'
  const selected = params.get('ticker') ?? ''

  function updateParams(status: string, ticker = '') {
    const next = new URLSearchParams()
    if (status !== 'all') next.set('status', status)
    if (ticker) next.set('ticker', ticker)
    setParams(next, { replace: true })
  }

  if (state.status !== 'loaded') {
    return (
      <PageLayout title="Watchlist">
        {state.status === 'error' ? (
          <LoadError message={state.message} onRetry={reload} />
        ) : (
          <p className={MUTED_TEXT}>Loading watchlist…</p>
        )}
      </PageLayout>
    )
  }

  const { items, available } = state.data
  const editing = items.find((item) => item.ticker === selected)
  const preselected = available.some((s) => s.ticker === selected)
  const query = search.trim().toLowerCase()
  const visible = items.filter(
    (item) =>
      matches(item, filter) && (item.ticker + ' ' + item.name).toLowerCase().includes(query),
  )

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Watchlist</h1>
          <p className={MUTED_TEXT + ' mt-1'}>
            Follow securities privately, even if you don’t hold them.{' '}
            <Link className={TEXT_LINK} to={ROUTES.catalogue}>
              Security catalogue
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={ROUTES.priceAlerts}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-50"
          >
            Alert history
            {alerts.state.status === 'loaded' &&
              alerts.state.data > 0 &&
              ' (' + alerts.state.data + ' unread)'}
          </Link>
          <Button
            variant="secondary"
            disabled={isRefreshing}
            onClick={() => {
              setNotice('')
              alerts.reload()
              reload()
            }}
          >
            {isRefreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
          <Button disabled={!available.length || isRefreshing} onClick={() => setAdding(true)}>
            Add security
          </Button>
        </div>
      </div>

      {notice && <Alert variant="success">{notice}</Alert>}
      {selected && !editing && !preselected && (
        <Alert variant="warning">This security is unavailable.</Alert>
      )}
      <Card
        title="Closing price targets"
        padded={false}
        aside={
          items.length > 0 && (
            <SearchInput
              label="Search watchlist"
              placeholder="Ticker or name"
              value={search}
              onChange={setSearch}
            />
          )
        }
      >
        {items.length === 0 ? (
          <div className="px-6 pb-6 text-sm text-slate-600">
            {available.length
              ? 'Add a security to see its latest close. You can set a target now or later.'
              : 'There are no securities available to follow yet.'}
          </div>
        ) : (
          <>
            <div className="space-y-4 px-6 pb-4">
              <p className={MUTED_TEXT}>
                Only current daily closes can reach a target. Stale or missing prices pause
                tracking.
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter watchlist">
                {Object.entries(filters).map(([key, label]) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={filter === key}
                    className={
                      'rounded-md px-3 py-2 text-sm font-medium ' +
                      FOCUS_OUTLINE +
                      (filter === key
                        ? ' bg-slate-900 text-white'
                        : ' bg-slate-100 text-slate-700 hover:bg-slate-200')
                    }
                    onClick={() => updateParams(key)}
                  >
                    {label} ({items.filter((item) => matches(item, key)).length})
                  </button>
                ))}
              </div>
            </div>
            {visible.length === 0 ? (
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-6 py-5">
                <p className={MUTED_TEXT}>No securities match these filters.</p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('')
                    updateParams('all')
                  }}
                >
                  Clear filters
                </Button>
              </div>
            ) : (
              <ul
                className="divide-y divide-slate-200 border-t border-slate-200"
                aria-label="Watched securities"
              >
                {visible.map((item) => (
                  <WatchedSecurity
                    key={item.ticker}
                    item={item}
                    onEdit={() => updateParams(filter, item.ticker)}
                    onRemove={() => setRemoving(item)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </Card>
      {(adding || editing || preselected) && (
        <WatchlistEditor
          item={editing}
          available={available}
          initialTicker={preselected || editing ? selected : ''}
          onClose={() => {
            setAdding(false)
            if (selected) updateParams(filter)
          }}
          onSaved={(ticker) => {
            setNotice(ticker + (editing ? ' updated.' : ' added to your watchlist.'))
            if (adding) updateParams('all')
            setSearch('')
            reload()
          }}
        />
      )}
      {removing && (
        <ReviewDialog
          title={'Remove ' + removing.ticker + '?'}
          action="Remove security"
          reason={false}
          onSave={async () => {
            await removeWatch(removing.ticker)
            setNotice(removing.ticker + ' removed from your watchlist.')
            reload()
          }}
          onClose={() => setRemoving(undefined)}
        >
          This removes {removing.ticker} and its target from your watchlist. Past alerts, holdings
          and trades stay unchanged.
        </ReviewDialog>
      )}
    </PageLayout>
  )
}
