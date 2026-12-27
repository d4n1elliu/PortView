import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router'

import { getHolding } from '../api/holdings'
import { listSecurityPrices } from '../api/securities'
import { listTrades } from '../api/trades'
import type { Holding, TradeSortKey } from '../api/types'
import Alert from '../components/ui/Alert'
import CorporateActions from '../components/CorporateActions'
import Card from '../components/ui/Card'
import LoadError from '../components/ui/LoadError'
import LoadState from '../components/ui/LoadState'
import NotFoundNote from '../components/ui/NotFoundNote'
import PriceChart from '../components/PriceChart'
import SecurityPosition from '../components/SecurityPosition'
import SecurityResearch from '../components/SecurityResearch'
import TradeTable from '../components/TradeTable'
import { SECURITY_TRADES_LIMIT } from '../config'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { formatCount, formatDate } from '../lib/format'
import { nextSort } from '../lib/sorting'
import { MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { pricesAsAt } from '../lib/valuation'
import { NEWEST_FIRST, NO_TRADE_FILTERS } from '../lib/trades'
import { ROUTES } from '../routes'

function SecurityPage() {
  const ticker = (useParams().ticker ?? '').toUpperCase()

  return <SecurityView key={ticker} ticker={ticker} />
}

function SecurityView({ ticker }: { ticker: string }) {
  const loadHolding = useCallback((signal: AbortSignal) => getHolding(ticker, signal), [ticker])
  const { state, reload } = useApiQuery(loadHolding, { keepPreviousData: true })

  return (
    <PageLayout title={ticker}>
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading {ticker}…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && state.data === null && (
        <NotFoundNote
          message={`No security has the ticker ${ticker}.`}
          backTo={ROUTES.holdings}
          backLabel="Back to Holdings"
        />
      )}
      {state.status === 'loaded' && state.data !== null && (
        <SecurityDetails holding={state.data} reloadHolding={reload} />
      )}
    </PageLayout>
  )
}

function SecurityDetails({
  holding,
  reloadHolding,
}: {
  holding: Holding
  reloadHolding: () => void
}) {
  const { ticker, currency } = holding
  const [sort, setSort] = useState(NEWEST_FIRST)
  const { state: auth } = useAuth()
  const aiEnabled = auth.status === 'signedIn' && auth.user.ai_enabled

  const loadPrices = useCallback(
    (signal: AbortSignal) => listSecurityPrices(ticker, signal),
    [ticker],
  )
  const loadTrades = useCallback(
    (signal: AbortSignal) =>
      listTrades(
        { filters: { ...NO_TRADE_FILTERS, ticker }, sort },
        { limit: SECURITY_TRADES_LIMIT, offset: 0 },
        signal,
      ),
    [ticker, sort],
  )
  const { state: prices, reload: reloadPrices } = useApiQuery(loadPrices)
  const { state: trades, reload: reloadTrades } = useApiQuery(loadTrades, {
    keepPreviousData: true,
  })
  const page = trades.status === 'loaded' ? trades.data : null

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className={MUTED_TEXT}>
          {holding.security_name} · {holding.sector} · {holding.asset_class} · {currency}
        </p>
        <Link className={TEXT_LINK} to={ROUTES.watchlist + '?ticker=' + encodeURIComponent(ticker)}>
          Manage {ticker} on watchlist
        </Link>
      </div>

      {holding.price_status === 'stale' && holding.price_date && (
        <Alert variant="warning">
          Stale price. This position uses the {formatDate(holding.price_date)} close, more than
          three weekdays old.
        </Alert>
      )}
      {holding.price_status === 'missing' && (
        <Alert variant="warning">
          No closing price is available. This position is excluded from market value and allocation.
        </Alert>
      )}
      <SecurityPosition holding={holding} />

      <CorporateActions
        ticker={ticker}
        onChanged={() => {
          reloadHolding()
          reloadPrices()
        }}
      />

      <Card title="Closing price" aside={pricesAsAt(holding.price_date)}>
        <p className={MUTED_TEXT}>
          Closing prices reflect recorded splits. Trade markers show the original executions.
        </p>
        <LoadState
          state={prices}
          onRetry={reloadPrices}
          loadingText="Loading prices…"
          emptyText="No prices are stored for this security yet."
          isEmpty={(loaded) => loaded.length === 0}
        >
          {(loaded) => (
            <PriceChart
              ticker={ticker}
              currency={currency}
              prices={loaded}
              trades={page?.items ?? []}
            />
          )}
        </LoadState>
      </Card>

      <Card
        title="Trades"
        padded={!page || page.total === 0}
        aside={page && page.total > 0 && tradeCount(page.items.length, page.total)}
      >
        <LoadState
          state={trades}
          onRetry={reloadTrades}
          loadingText="Loading trades…"
          emptyText="No trades yet."
          isEmpty={(loaded) => loaded.total === 0}
        >
          {(loaded) => (
            <TradeTable
              trades={loaded.items}
              sort={sort}
              onSort={(sortKey: TradeSortKey) => setSort(nextSort(sort, sortKey))}
            />
          )}
        </LoadState>
      </Card>

      {aiEnabled && <SecurityResearch ticker={ticker} />}
    </>
  )
}

function tradeCount(shown: number, total: number): string {
  const count = formatCount(total, 'trade', 'trades')
  return shown < total ? `Showing ${shown} of ${count}` : count
}

export default SecurityPage
