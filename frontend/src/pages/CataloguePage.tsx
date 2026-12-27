import { useState } from 'react'
import { Link } from 'react-router'
import { listCatalogue } from '../api/securities'
import type { CatalogueAction, CatalogueEntry } from '../api/securities'
import Alert from '../components/ui/Alert'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import DataTable from '../components/ui/DataTable'
import type { Column } from '../components/ui/DataTable'
import LoadError from '../components/ui/LoadError'
import SearchInput from '../components/ui/SearchInput'
import SecurityEditor from '../components/SecurityEditor'
import TickerLink from '../components/TickerLink'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { formatDate } from '../lib/format'
import { can } from '../lib/roles'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

const views = { active: 'Active', review: 'Missing or stale prices', archived: 'Archived' }
type View = keyof typeof views
const messages = { add: 'added', edit: 'updated', archive: 'archived', restore: 'restored' }

const columns: Column<CatalogueEntry>[] = [
  {
    header: 'Ticker',
    sortValue: (row) => row.ticker,
    render: (row) => (row.archived_at ? row.ticker : <TickerLink ticker={row.ticker} />),
  },
  {
    header: 'Security',
    sortValue: (row) => row.name,
    className: 'min-w-48 max-w-sm wrap-anywhere',
    render: (row) => (
      <div className="space-y-1">
        <div className="font-medium">{row.name}</div>
        <div className={MUTED_TEXT}>
          {row.asset_class} · {row.currency}
          {row.benchmark && ' · Benchmark'}
        </div>
      </div>
    ),
  },
  {
    header: 'Sector',
    className: 'min-w-32 max-w-52 wrap-anywhere',
    sortValue: (row) => row.sector,
    render: (row) => row.sector,
  },
  {
    header: 'Latest close',
    sortValue: (row) => row.price_date,
    className: 'whitespace-nowrap',
    render: (row) => (
      <div className="flex flex-wrap items-center gap-2">
        {row.price_date && formatDate(row.price_date)}
        {!row.archived_at && (
          <Badge tone={row.price_status === 'current' ? 'positive' : 'warning'}>
            {{ current: 'Current', stale: 'Stale', missing: 'Missing' }[row.price_status]}
          </Badge>
        )}
        {row.archived_at && !row.price_date && 'No prices'}
      </div>
    ),
  },
]

function matches(row: CatalogueEntry, view: View) {
  if (row.archived_at) return view === 'archived'
  return view === 'active' || (view === 'review' && row.price_status !== 'current')
}

export default function CataloguePage() {
  const { state: auth } = useAuth()
  const user = auth.status === 'signedIn' ? auth.user : null
  const manage = can(user, 'manage_securities')
  const { state, reload, isRefreshing } = useApiQuery(listCatalogue, { keepPreviousData: true })
  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>('active')
  const [action, setAction] = useState<CatalogueAction>()
  const [notice, setNotice] = useState<{ ticker: string; type: CatalogueAction['type'] }>()
  if (state.status !== 'loaded') {
    return (
      <PageLayout title="Security catalogue">
        {state.status === 'error' ? (
          <LoadError message={state.message} onRetry={reload} />
        ) : (
          <p className={MUTED_TEXT}>Loading catalogue…</p>
        )}
      </PageLayout>
    )
  }

  const all = state.data
  const term = query.trim().toLowerCase().replace(/\.ax$/, '')
  const rows = all.filter(
    (row) =>
      matches(row, view) &&
      [row.name, row.ticker, row.sector, row.asset_class].some((value) =>
        value.toLowerCase().includes(term),
      ),
  )
  const fields = [...columns]
  if (manage) {
    fields.push({
      header: 'Actions',
      render: (row) => (
        <div className="flex gap-3">
          {row.archived_at ? (
            <button
              className={TEXT_LINK}
              disabled={isRefreshing}
              aria-label={'Restore ' + row.ticker}
              onClick={() => setAction({ type: 'restore', row })}
            >
              Restore
            </button>
          ) : (
            <>
              <button
                className={TEXT_LINK}
                disabled={isRefreshing}
                aria-label={'Edit ' + row.ticker}
                onClick={() => setAction({ type: 'edit', row })}
              >
                Edit
              </button>
              {!row.benchmark && (
                <button
                  className={TEXT_LINK}
                  disabled={isRefreshing}
                  aria-label={'Archive ' + row.ticker}
                  onClick={() => setAction({ type: 'archive', row })}
                >
                  Archive
                </button>
              )}
            </>
          )}
        </div>
      ),
    })
  }

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Security catalogue</h1>
          <p className={MUTED_TEXT + ' mt-1'}>
            Shared across trades, watchlists, allocation and research.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={isRefreshing}
            onClick={() => {
              setNotice(undefined)
              reload()
            }}
          >
            {isRefreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
          {manage && (
            <Button disabled={isRefreshing} onClick={() => setAction({ type: 'add' })}>
              Add security
            </Button>
          )}
        </div>
      </div>
      {notice && (
        <Alert variant="success">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>
              {notice.ticker} {messages[notice.type]}.
            </span>
            {notice.type !== 'archive' && (
              <>
                {can(user, 'import_trades') && (
                  <Link
                    className={TEXT_LINK}
                    to={ROUTES.trades + '?record=' + encodeURIComponent(notice.ticker)}
                  >
                    Record trade
                  </Link>
                )}
                <Link
                  className={TEXT_LINK}
                  to={ROUTES.watchlist + '?ticker=' + encodeURIComponent(notice.ticker)}
                >
                  Manage on watchlist
                </Link>
              </>
            )}
          </div>
        </Alert>
      )}
      <Card
        title="Securities"
        padded={false}
        aside={
          <SearchInput
            label="Search securities"
            placeholder="Ticker, name, sector or class"
            value={query}
            onChange={setQuery}
          />
        }
      >
        <div className="flex flex-wrap gap-2 px-6 pb-4" role="group" aria-label="Filter securities">
          {(Object.keys(views) as View[]).map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className={
                'rounded-md px-3 py-2 text-sm font-medium ' +
                FOCUS_OUTLINE +
                (view === key
                  ? ' bg-slate-900 text-white'
                  : ' bg-slate-100 text-slate-700 hover:bg-slate-200')
              }
            >
              {views[key]} ({all.filter((row) => matches(row, key)).length})
            </button>
          ))}
        </div>
        {rows.length ? (
          <DataTable
            label="Securities in the catalogue"
            rows={rows}
            columns={fields}
            getRowKey={(row) => row.id}
          />
        ) : (
          <p className={'px-6 pb-6 ' + MUTED_TEXT}>
            {!all.length
              ? 'The catalogue is empty. Operations can add the first security.'
              : term
                ? 'No securities match your search.'
                : view === 'review'
                  ? 'No active securities have missing or stale prices.'
                  : 'No securities in this view.'}
          </p>
        )}
      </Card>
      <p className={MUTED_TEXT}>
        New tickers receive prices when the scheduled weekday refresh finds a close. Review
        catalogue changes in{' '}
        <Link to={ROUTES.trades + '#audit'} className={TEXT_LINK}>
          audit history
        </Link>
        .
      </p>
      {manage && action && (
        <SecurityEditor
          action={action}
          securities={all}
          onClose={() => setAction(undefined)}
          onSaved={({ ticker }) => {
            setNotice({ ticker, type: action.type })
            setView(action.type === 'archive' ? 'archived' : 'active')
            setQuery('')
            reload()
          }}
        />
      )}
    </PageLayout>
  )
}
