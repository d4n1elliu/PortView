import { useCallback, useEffect, useState } from 'react'

import { Link, useLocation, useSearchParams } from 'react-router'
import { listSecurities } from '../api/securities'
import { exportTrades, listTrades, voidTrade } from '../api/trades'
import type { TradeQuery } from '../api/trades'
import type { Trade, TradeSortKey } from '../api/types'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import CorporateActions from '../components/CorporateActions'
import DownloadButton from '../components/DownloadButton'
import ImportHistory from '../components/ImportHistory'
import LedgerActivity from '../components/LedgerActivity'
import LoadError from '../components/ui/LoadError'
import Pagination from '../components/ui/Pagination'
import ReviewDialog from '../components/ReviewDialog'
import RoleNote from '../components/RoleNote'
import TradeCorrection, { TradeSummary } from '../components/TradeCorrection'
import TradeEntry from '../components/TradeEntry'
import TradeFilters from '../components/TradeFilters'
import TradeImport from '../components/TradeImport'
import TradeTable from '../components/TradeTable'
import { reviewTarget } from '../features/dataQuality/review'
import SetupLink from '../features/onboarding/SetupLink'
import type { SavedView } from '../features/savedViews/api'
import SavedViewPage from '../features/savedViews/SavedViewPage'
import SavedViews from '../features/savedViews/SavedViews'
import { tradeQuery, tradesView } from '../features/savedViews/settings'
import { PAGE_SIZE } from '../config'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { formatRange } from '../lib/format'
import { can } from '../lib/roles'
import { nextSort } from '../lib/sorting'
import { MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { hasTradeFilters } from '../lib/trades'
import { ROUTES } from '../routes'

const EXPORT_FILE_NAME = 'trades.csv'

function TradesPage() {
  return <SavedViewPage page="trades">{(view) => <Trades view={view} />}</SavedViewPage>
}

function Trades({ view }: { view?: SavedView }) {
  const { hash, state: origin } = useLocation()
  const target = view ? undefined : reviewTarget(origin).trade
  useEffect(() => {
    if (hash === '#audit') document.getElementById('audit')?.scrollIntoView()
  }, [hash])
  const [query, setQuery] = useState<TradeQuery>(() =>
    target
      ? {
          filters: { ticker: target.ticker, side: '', dateFrom: target.date, dateTo: target.date },
          sort: { key: 'trade_date', direction: 'ascending' },
        }
      : tradeQuery(view?.settings),
  )
  const [offset, setOffset] = useState(() =>
    target ? Math.floor((target.number - 1) / PAGE_SIZE) * PAGE_SIZE : 0,
  )

  const loadTrades = useCallback(
    (signal: AbortSignal) => listTrades(query, { limit: PAGE_SIZE, offset }, signal),
    [query, offset],
  )
  const { state: trades, reload: reloadTrades } = useApiQuery(loadTrades, {
    keepPreviousData: true,
  })
  const [editing, setEditing] = useState<Trade>()
  const [adding, setAdding] = useState(false)
  const [params, setParams] = useSearchParams()
  const requested = view ? '' : (params.get('record') ?? '')
  const [voiding, setVoiding] = useState<Trade>()
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState('')
  const { state: catalogue, reload: reloadCatalogue } = useApiQuery(listSecurities)
  const securities = catalogue.status === 'loaded' ? catalogue.data : []
  const tickers = securities.map((security) => security.ticker)
  const initialTicker = tickers.includes(requested) ? requested : ''
  const { state: auth } = useAuth()

  const user = auth.status === 'signedIn' ? auth.user : null
  const canImport = can(user, 'import_trades')
  const canExport = can(user, 'export_trades')
  const page = trades.status === 'loaded' ? trades.data : null
  const filtered = hasTradeFilters(query.filters)

  function showFromFirstPage(next: TradeQuery) {
    setQuery(next)
    setOffset(0)
  }

  function handleSort(sortKey: TradeSortKey) {
    showFromFirstPage({ ...query, sort: nextSort(query.sort, sortKey) })
  }

  function refresh(message = '') {
    setNotice(message)
    setOffset(0)
    reloadTrades()
    setVersion((v) => v + 1)
  }

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Trades</h1>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Link to={ROUTES.catalogue} className={TEXT_LINK}>
            Security catalogue
          </Link>
          {canImport && (
            <Button disabled={!securities.length} onClick={() => setAdding(true)}>
              Record trade
            </Button>
          )}
        </div>
      </div>
      {canImport && catalogue.status === 'error' && (
        <LoadError message={catalogue.message} onRetry={reloadCatalogue} />
      )}
      {canImport && catalogue.status === 'loaded' && !securities.length && (
        <Alert variant="info">
          The security catalogue is empty. Add securities before recording trades.
        </Alert>
      )}
      {notice && <Alert variant="success">{notice}</Alert>}
      {canImport && <TradeImport tickers={tickers} onImported={() => refresh()} />}
      {user && !canImport && (
        <RoleNote
          title="Manage trades"
          role={user.role}
          can="view trades"
          cannot="record, import or change them"
        />
      )}

      <CorporateActions tickers={tickers} onChanged={() => setVersion((v) => v + 1)} />

      <Card
        title="Trades"
        padded={false}
        aside={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {page && page.total > 0 && formatRange(page.offset, page.items.length, page.total)}
            <SavedViews active={view} current={tradesView(query)} />
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4 sm:px-6">
          <TradeFilters
            filters={query.filters}
            tickers={tickers}
            onChange={(filters) => showFromFirstPage({ ...query, filters })}
          />
          {canExport && (
            <DownloadButton
              label="Export CSV"
              fileName={EXPORT_FILE_NAME}
              download={() => exportTrades(query)}
            />
          )}
        </div>

        {trades.status === 'loading' && (
          <p className={`px-6 pb-6 ${MUTED_TEXT}`}>Loading trades…</p>
        )}

        {trades.status === 'error' && (
          <LoadError message={trades.message} onRetry={reloadTrades} className="px-6 pb-6" />
        )}

        {page && page.total === 0 && !filtered && (
          <p className={`px-6 pb-6 ${MUTED_TEXT}`}>
            No trades yet. <SetupLink />
          </p>
        )}

        {page && page.total === 0 && filtered && (
          <p className={`px-6 pb-6 ${MUTED_TEXT}`}>No trades match the filters.</p>
        )}

        {page && page.total > 0 && (
          <>
            <TradeTable
              trades={page.items}
              reviewId={target?.id}
              sort={query.sort}
              onSort={handleSort}
              actions={canImport ? { correct: setEditing, void: setVoiding } : undefined}
            />
            <Pagination
              offset={offset}
              pageSize={PAGE_SIZE}
              total={page.total}
              onChange={setOffset}
            />
          </>
        )}
      </Card>

      <ImportHistory
        key={'imports' + version}
        canImport={canImport}
        onRolledBack={() => refresh('Import rolled back. Portfolio figures have been updated.')}
      />
      <div id="audit">
        <LedgerActivity key={'events' + version} />
      </div>
      {canImport && (adding || initialTicker) && (
        <TradeEntry
          initialTicker={initialTicker}
          securities={securities}
          onClose={() => {
            setAdding(false)
            if (requested) setParams({}, { replace: true })
          }}
          onSaved={(trade) =>
            refresh(`${trade.ticker} trade #${trade.id} recorded. See audit history for details.`)
          }
        />
      )}
      {canImport && voiding && (
        <ReviewDialog
          title={'Void trade #' + voiding.id}
          action="Void trade"
          onClose={() => setVoiding(undefined)}
          onSave={async (data) => {
            await voidTrade(voiding, String(data.get('reason')).trim())
            refresh(`Trade #${voiding.id} voided. See audit history for details.`)
          }}
        >
          <TradeSummary trade={voiding} />
          <Alert variant="warning">
            This removes the trade from holdings, cash and performance calculations. The original
            details and your reason stay in audit history.
          </Alert>
        </ReviewDialog>
      )}
      {canImport && editing && (
        <TradeCorrection
          trade={editing}
          tickers={tickers}
          onClose={() => setEditing(undefined)}
          onChanged={() => refresh('Trade corrected. See audit history for details.')}
        />
      )}
    </PageLayout>
  )
}

export default TradesPage
