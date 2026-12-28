import { useCallback } from 'react'
import { Link, useParams } from 'react-router'

import { getHolding } from '../api/holdings'
import { getSecurityHistory } from '../api/securities'
import type { Holding } from '../api/types'
import Alert from '../components/ui/Alert'
import CorporateActions from '../components/CorporateActions'
import Card from '../components/ui/Card'
import LoadError from '../components/ui/LoadError'
import LoadState from '../components/ui/LoadState'
import NotFoundNote from '../components/ui/NotFoundNote'
import PriceChart from '../components/PriceChart'
import SecurityPosition from '../components/SecurityPosition'
import SecurityResearch from '../components/SecurityResearch'
import TradeLedger from '../features/trades/TradeLedger'
import { useTradeLedger } from '../features/trades/useTradeLedger'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { formatDate } from '../lib/format'
import { can } from '../lib/roles'
import { MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { pricesAsAt } from '../lib/valuation'
import { ROUTES, watchlistPath } from '../routes'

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
  const ledger = useTradeLedger({ fixedTicker: ticker })
  const { state: auth } = useAuth()
  const user = auth.status === 'signedIn' ? auth.user : null

  const loadPrices = useCallback(
    (signal: AbortSignal) => getSecurityHistory(ticker, signal),
    [ticker],
  )
  const { state: prices, reload: reloadPrices } = useApiQuery(loadPrices)

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className={MUTED_TEXT}>
          {holding.security_name} · {holding.sector} · {holding.asset_class} · {currency}
        </p>
        <Link className={TEXT_LINK} to={watchlistPath(ticker)}>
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
          isEmpty={(loaded) => loaded.prices.length === 0}
        >
          {(loaded) => (
            <PriceChart
              ticker={ticker}
              currency={currency}
              prices={loaded.prices}
              events={loaded.events}
            />
          )}
        </LoadState>
      </Card>

      <TradeLedger ledger={ledger} canExport={can(user, 'export_trades')} />

      {user?.ai_enabled && <SecurityResearch ticker={ticker} />}
    </>
  )
}

export default SecurityPage
