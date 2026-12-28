import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { listSecurities } from '../../api/securities'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import SearchInput from '../../components/ui/SearchInput'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { useApiQuery } from '../../hooks/useApiQuery'
import { LAYOUTS, useTableLayout } from '../../hooks/useTableLayout'
import { nextSort, type SortBy } from '../../lib/sorting'
import { ACTION_BUTTON, MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import { PRICE_ALERT_SETTINGS, ROUTES } from '../../routes'
import { getWatchlist, removeWatch, unreadPriceAlerts } from './api'
import type { WatchlistItem } from './api'
import { filters, matches, type WatchlistFilter } from './filters'
import WatchlistEditor from './WatchlistEditor'
import WatchlistHeader from './WatchlistHeader'
import WatchlistResults from './WatchlistResults'
import WatchlistSummary from './WatchlistSummary'

const orders = [
  { key: 'ticker', direction: 'ascending', label: 'Ticker A–Z' },
  { key: 'ticker', direction: 'descending', label: 'Ticker Z–A' },
  { key: 'day_change', direction: 'descending', label: 'Biggest gain' },
  { key: 'day_change', direction: 'ascending', label: 'Biggest fall' },
  { key: 'distance', direction: 'ascending', label: 'Nearest target' },
  { key: 'distance', direction: 'descending', label: 'Furthest target' },
] as const

async function loadWatchlist(signal: AbortSignal) {
  const [items, securities] = await Promise.all([getWatchlist(signal), listSecurities(signal)])
  const watched = new Set(items.map((item) => item.ticker))
  return { items, available: securities.filter((s) => !watched.has(s.ticker)) }
}

export default function WatchlistScreen() {
  const { state, reload, isRefreshing } = useApiQuery(loadWatchlist, { keepPreviousData: true })
  const alerts = useApiQuery(unreadPriceAlerts)
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [layout, setLayout] = useTableLayout()
  const [sort, setSort] = useState<SortBy<string>>(orders[0])
  const [notice, setNotice] = useState('')
  const [removing, setRemoving] = useState<WatchlistItem>()
  const [adding, setAdding] = useState(false)
  const filter = filters.find(({ key }) => key === params.get('status'))?.key ?? 'all'
  const selected = params.get('ticker') ?? ''

  function updateParams(status: WatchlistFilter, ticker = '') {
    const next = new URLSearchParams()
    if (status !== 'all') next.set('status', status)
    if (ticker) next.set('ticker', ticker)
    setParams(next, { replace: true })
  }

  if (state.status !== 'loaded') {
    return (
      <>
        <WatchlistHeader />
        {state.status === 'error' ? (
          <LoadError message={state.message} onRetry={reload} />
        ) : (
          <p className={MUTED_TEXT}>Loading watchlist…</p>
        )}
      </>
    )
  }

  const { items, available } = state.data
  const unread = alerts.state.status === 'loaded' ? alerts.state.data : 0
  const editing = items.find((item) => item.ticker === selected)
  const preselected = available.some((s) => s.ticker === selected)
  const query = search.trim().toLowerCase()
  const visible = items.filter(
    (item) =>
      matches(item, filter) && (item.ticker + ' ' + item.name).toLowerCase().includes(query),
  )

  function refresh() {
    setNotice('')
    alerts.reload()
    reload()
  }

  return (
    <>
      <WatchlistHeader
        unread={unread}
        refreshing={isRefreshing}
        onRefresh={refresh}
        onAdd={available.length ? () => setAdding(true) : undefined}
      />

      {notice && <Alert variant="success">{notice}</Alert>}
      {selected && !editing && !preselected && (
        <Alert variant="warning">This security is unavailable.</Alert>
      )}
      {items.length > 0 && (
        <WatchlistSummary items={items} active={filter} onChange={updateParams} />
      )}
      <section
        className="min-w-0 rounded-xl border border-slate-200 bg-white"
        aria-busy={isRefreshing}
      >
        <div className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-6 sm:py-4">
          <div className="mr-auto flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Securities</h2>
            {items.length > 0 && (
              <span
                aria-live="polite"
                aria-atomic="true"
                className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-600 max-[23rem]:sr-only"
              >
                {visible.length === items.length
                  ? items.length
                  : visible.length + ' of ' + items.length}
                <span className="sr-only"> securities shown</span>
              </span>
            )}
          </div>
          {items.length > 0 && (
            <>
              <div className="flex min-w-0 items-center gap-2 max-lg:order-last max-lg:w-full max-[23rem]:[&_input]:px-2 max-[23rem]:[&_input]:placeholder:text-sm">
                <SearchInput
                  label="Search watchlist"
                  placeholder="Search"
                  value={search}
                  onChange={setSearch}
                />
                <select
                  aria-label="Sort by"
                  className={TEXT_INPUT + ' max-sm:w-42 shrink-0 sm:w-auto'}
                  value={orders.findIndex(
                    ({ key, direction }) => sort.key === key && sort.direction === direction,
                  )}
                  onChange={(event) => setSort(orders[Number(event.target.value)])}
                >
                  {orders.map(({ label }, index) => (
                    <option key={label} value={index}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <ViewSwitch
                label="Watchlist layout"
                options={LAYOUTS}
                value={layout}
                onChange={setLayout}
              />
            </>
          )}
        </div>
        {items.length === 0 ? (
          <div className="space-y-2 border-t border-slate-100 px-4 py-10 text-center">
            <h3 className="font-semibold">Your watchlist is empty</h3>
            <p className={MUTED_TEXT}>
              {available.length
                ? 'Add a security to see its latest close and daily change. Set a price target now or later.'
                : 'There are no securities available to follow yet.'}
            </p>
          </div>
        ) : visible.length === 0 ? (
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
          <WatchlistResults
            items={items}
            visible={visible}
            cards={layout === 'Cards'}
            sort={sort}
            onSort={(key) => setSort(nextSort(sort, key))}
            onEdit={(item) => updateParams(filter, item.ticker)}
            onRemove={setRemoving}
          />
        )}
      </section>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <p>Only you can see this watchlist. Stale or missing prices pause target tracking.</p>
        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>a]:grow">
          <Link className={ACTION_BUTTON} to={PRICE_ALERT_SETTINGS}>
            Price alert emails
          </Link>
          <Link className={ACTION_BUTTON} to={ROUTES.catalogue}>
            Security catalogue
          </Link>
        </div>
      </div>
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
            if (!editing) setSearch('')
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
    </>
  )
}
