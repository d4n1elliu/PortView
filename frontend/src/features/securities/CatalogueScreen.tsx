import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'

import { listCatalogue, type CatalogueAction } from '../../api/securities'
import SecurityEditor from '../../components/SecurityEditor'
import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { PAGE_SIZE } from '../../config'
import { useApiQuery } from '../../hooks/useApiQuery'
import { LAYOUTS, useTableLayout } from '../../hooks/useTableLayout'
import PageHeader from '../../layouts/PageHeader'
import { useAuth } from '../../lib/auth'
import { formatCount, formatRange } from '../../lib/format'
import { can } from '../../lib/roles'
import { nextSort } from '../../lib/sorting'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { recordTradePath, ROUTES, watchlistPath } from '../../routes'
import { reviewTarget } from '../dataQuality/review'
import {
  catalogueResults,
  catalogueSearch,
  CLEAR_FILTERS,
  readCatalogue,
  type CatalogueSort,
  type CatalogueView,
} from './catalogue'
import CatalogueControls from './CatalogueControls'
import CatalogueResults from './CatalogueResults'
import CatalogueSummary from './CatalogueSummary'

const messages = { add: 'added', edit: 'updated', archive: 'archived', restore: 'restored' }

function emptyMessage(empty: boolean, view: CatalogueView) {
  if (empty) return 'The catalogue is empty. Operations can add the first security.'
  if (view.q || view.sector || view.asset_class) return 'No securities match your search.'
  if (view.status === 'review') return 'No active securities have missing or stale prices.'
  if (view.status === 'archived') return 'No securities are archived.'
  return 'No securities in this view.'
}

export default function CatalogueScreen() {
  const { state: auth } = useAuth()
  const user = auth.status === 'signedIn' ? auth.user : null
  const manage = can(user, 'manage_securities')
  const { state, reload, isRefreshing } = useApiQuery(listCatalogue, { keepPreviousData: true })
  const { search, state: origin } = useLocation()
  const [, setParams] = useSearchParams()
  const [view, setView] = useState(() =>
    readCatalogue(search, reviewTarget(origin).catalogueTicker),
  )
  const [automaticLayout] = useTableLayout()
  const layout = view.layout || automaticLayout
  const [action, setAction] = useState<CatalogueAction>()
  const [notice, setNotice] = useState<{ ticker: string; type: CatalogueAction['type'] }>()
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const returnTo = useRef(origin?.returnTicker)
  const entries = state.status === 'loaded' ? state.data : null
  const results = useMemo(() => catalogueResults(entries ?? [], view), [entries, view])
  const { rows, counts, page, offset, total } = results
  const params = catalogueSearch({ ...view, page: entries ? page : view.page })

  useEffect(() => {
    if (params !== search)
      setParams(params, {
        replace: true,
        state: origin?.catalogueTicker ? { ...origin, catalogueTicker: undefined } : origin,
        preventScrollReset: true,
      })
  }, [params, search, setParams, origin])

  useEffect(() => {
    if (!entries || !returnTo.current) return
    const target = document.getElementById('security-' + returnTo.current) ?? heading.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'center' })
    returnTo.current = undefined
  }, [entries])

  useEffect(() => {
    if (notice) feedback.current?.focus()
  }, [notice])

  function update(changes: Partial<CatalogueView>) {
    setView((current) => ({ ...current, page: 1, ...changes }))
  }

  function sortBy(key: CatalogueSort) {
    update({ sort: nextSort(view.sort, key) })
  }

  return (
    <>
      <PageHeader
        title="Security catalogue"
        description="Check price coverage across the shared catalogue."
      >
        {!manage && <Badge tone="neutral">Read only</Badge>}
        <Button
          variant="secondary"
          title="Reload the catalogue and stored prices"
          className="max-sm:grow"
          disabled={!entries || isRefreshing}
          onClick={() => {
            setNotice(undefined)
            reload()
          }}
        >
          {isRefreshing ? 'Refreshing…' : 'Refresh'}
        </Button>
        {manage && entries && (
          <Button
            aria-haspopup="dialog"
            className="max-sm:grow"
            disabled={isRefreshing}
            onClick={() => setAction({ type: 'add' })}
          >
            <span aria-hidden="true" className="mr-1.5">
              +
            </span>
            Add security
          </Button>
        )}
      </PageHeader>
      {notice && (
        <Alert variant="success">
          <div ref={feedback} tabIndex={-1} className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>
              {notice.ticker} {messages[notice.type]}.
            </span>
            {notice.type !== 'archive' && (
              <>
                {can(user, 'import_trades') && (
                  <Link className={TEXT_LINK} to={recordTradePath(notice.ticker)}>
                    Record trade
                  </Link>
                )}
                <Link className={TEXT_LINK} to={watchlistPath(notice.ticker)}>
                  Manage on watchlist
                </Link>
              </>
            )}
            <button
              type="button"
              className={TEXT_LINK + ' ml-auto'}
              onClick={() => setNotice(undefined)}
            >
              Dismiss
            </button>
          </div>
        </Alert>
      )}
      {state.status === 'loading' && (
        <p role="status" className={MUTED_TEXT}>
          Loading catalogue…
        </p>
      )}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {entries && (
        <>
          <CatalogueSummary
            counts={counts}
            status={view.status}
            onChange={(status) => update({ status })}
          />
          <section
            aria-labelledby="catalogue-heading"
            aria-busy={isRefreshing}
            className="min-w-0 overflow-clip rounded-xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]"
          >
            <div className="space-y-3 px-4 py-4 sm:px-6 sm:py-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-x-3 max-sm:flex-col">
                  <h2
                    id="catalogue-heading"
                    ref={heading}
                    tabIndex={-1}
                    className="scroll-mt-5 text-lg font-semibold"
                  >
                    Securities
                  </h2>
                  <span className={MUTED_TEXT} role="status">
                    {total > PAGE_SIZE
                      ? formatRange(offset, rows.length, total)
                      : formatCount(total, 'result', 'results')}
                  </span>
                </div>
                <ViewSwitch
                  label="Catalogue layout"
                  options={LAYOUTS}
                  value={layout}
                  onChange={(layout) => update({ layout, page })}
                />
              </div>
              <CatalogueControls
                entries={entries}
                view={view}
                cards={layout === 'Cards'}
                reviewCount={counts.missing + counts.stale}
                update={update}
                onSort={sortBy}
              />
            </div>
            {rows.length ? (
              <CatalogueResults
                rows={rows}
                cards={layout === 'Cards'}
                sort={view.sort}
                onSort={sortBy}
                search={params}
                refreshing={isRefreshing}
                onAction={manage ? setAction : undefined}
              />
            ) : (
              <p
                className={'border-t border-slate-200 px-4 py-8 text-center sm:px-6 ' + MUTED_TEXT}
              >
                {emptyMessage(!entries.length, view)}
              </p>
            )}
            <Pagination
              offset={offset}
              pageSize={PAGE_SIZE}
              total={total}
              onChange={(next) => {
                update({ page: 1 + next / PAGE_SIZE })
                heading.current?.focus({ preventScroll: true })
                heading.current?.scrollIntoView?.({ block: 'start' })
              }}
            />
          </section>
          <p className={MUTED_TEXT}>
            Closing prices reflect stock splits. Prices more than three weekdays old are stale. New
            tickers are checked at the next weekday refresh. See{' '}
            <Link to={ROUTES.trades + '#audit'} className={TEXT_LINK}>
              audit history
            </Link>
            .
          </p>
          {manage && action && (
            <SecurityEditor
              action={action}
              securities={entries}
              onClose={() => setAction(undefined)}
              onSaved={({ ticker }) => {
                setNotice({ ticker, type: action.type })
                if (action.type !== 'edit') {
                  update({
                    ...CLEAR_FILTERS,
                    q: ticker,
                    status: action.type === 'archive' ? 'archived' : 'active',
                  })
                }
                reload()
              }}
            />
          )}
        </>
      )}
    </>
  )
}
