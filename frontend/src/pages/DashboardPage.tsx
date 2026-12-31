import { useState } from 'react'
import { Link, useLocation } from 'react-router'

import { listHoldings } from '../api/holdings'
import LoadError from '../components/ui/LoadError'
import { StatTilesLoading } from '../components/ui/StatTiles'
import SummaryLoading from '../components/ui/SummaryLoading'
import MarketData from '../components/MarketData'
import OversoldWarning from '../components/OversoldWarning'
import { getCashBalances } from '../features/cash/api'
import { getLayout, type ChartId, type Layout } from '../features/dashboard/api'
import DashboardCharts from '../features/dashboard/DashboardCharts'
import DashboardHeader from '../features/dashboard/DashboardHeader'
import LayoutEditor from '../features/dashboard/LayoutEditor'
import PinnedViews from '../features/dashboard/PinnedViews'
import PortfolioOverview from '../features/dashboard/PortfolioOverview'
import { defaultCharts, visibleCharts } from '../features/dashboard/layout'
import PortfolioHealth from '../features/health/PortfolioHealth'
import SetupLink from '../features/onboarding/SetupLink'
import WelcomeBanner from '../features/onboarding/WelcomeBanner'
import WatchlistHighlights from '../features/watchlist/WatchlistHighlights'
import { getWatchlist, unreadPriceAlerts } from '../features/watchlist/api'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { allPositionsClosed, commonCurrency } from '../lib/holdings'
import { ACTION_BUTTON, MUTED_TEXT } from '../lib/styles'
import { priceCoverage } from '../lib/valuation'
import { ROUTES } from '../routes'

function loadAllHoldings(signal: AbortSignal) {
  return listHoldings({ includeClosed: true }, signal)
}

function SummaryError({
  source,
  message,
  onRetry,
}: {
  source: 'holdings' | 'cash'
  message: string
  onRetry: () => void
}) {
  return (
    <section className="grid min-h-80 content-center gap-4 rounded-xl border border-slate-200 bg-white p-6 lg:min-h-56">
      <div>
        <h2 className="text-lg font-semibold">Portfolio value unavailable</h2>
        <p className={MUTED_TEXT + ' mt-1'}>
          {source === 'holdings'
            ? 'We couldn’t load your holdings. Retry to refresh both holdings and cash.'
            : 'We need your cash balance to calculate the total. Retrying only refreshes cash.'}
        </p>
      </div>
      <LoadError message={message} onRetry={onRetry} />
    </section>
  )
}

function DashboardPage() {
  const { hash } = useLocation()
  const { state, reload } = useApiQuery(loadAllHoldings)
  const cash = useApiQuery(getCashBalances)
  const preferences = useApiQuery(getLayout)
  const [applied, setApplied] = useState<Layout>()
  const [editing, setEditing] = useState(false)
  const layout = applied ?? (preferences.state.status === 'loaded' ? preferences.state.data : null)
  const watchlist = useApiQuery(getWatchlist)
  const alerts = useApiQuery(unreadPriceAlerts)

  const holdings = state.status === 'loaded' ? state.data : []
  const balances = cash.state.status === 'loaded' ? cash.state.data : []
  // An empty holdings list can still be a cash-only portfolio.
  const loadingSummary =
    state.status === 'loading' ||
    (state.status === 'loaded' && !holdings.length && cash.state.status === 'loading')
  const showSummary = state.status === 'loaded' && !loadingSummary
  const currency = commonCurrency(holdings)
  const coverage = priceCoverage(holdings)
  const charts = layout?.charts ?? (preferences.state.status === 'error' ? defaultCharts : null)
  const showOnce = hash === '#drawdown' && !!currency && !!charts && !charts.includes('performance')
  const order: ChartId[] = showOnce ? ['performance', ...charts] : (charts ?? [])
  const visible = visibleCharts(order, {
    cash: showSummary && balances.length > 0,
    currency,
    priced: coverage.priced.length > 0,
  })
  const showMarket = showSummary && coverage.total > 0
  const noTrades = showSummary && holdings.length === 0
  const welcome = !loadingSummary && layout?.welcome_dismissed === false && (
    <WelcomeBanner
      personal={layout.can_manage}
      empty={noTrades && cash.state.status === 'loaded' && balances.length === 0}
    />
  )
  const showSetupLink = layout?.welcome_dismissed ?? preferences.state.status === 'error'

  function refreshPortfolio() {
    reload()
    cash.reload()
  }

  function refreshDashboard() {
    refreshPortfolio()
    setApplied(undefined)
    preferences.reload()
    watchlist.reload()
    alerts.reload()
  }

  return (
    <PageLayout>
      <DashboardHeader
        charts={visible}
        showMarket={showMarket}
        unread={
          alerts.state.status === 'loading'
            ? null
            : alerts.state.status === 'loaded'
              ? alerts.state.data
              : 0
        }
        loadingLayout={!layout && preferences.state.status === 'loading'}
        onCustomise={layout?.can_manage ? () => setEditing(true) : undefined}
      />
      {layout?.can_manage && editing && (
        <LayoutEditor layout={layout} onApply={setApplied} onClose={() => setEditing(false)} />
      )}
      {preferences.state.status === 'error' && (
        <LoadError
          message={
            'Using the default dashboard because your layout could not load. ' +
            preferences.state.message
          }
          onRetry={preferences.reload}
        />
      )}
      {loadingSummary && (
        <div className="space-y-4">
          <SummaryLoading section="dashboard" />
          <StatTilesLoading />
        </div>
      )}
      {state.status === 'error' && (
        <SummaryError source="holdings" message={state.message} onRetry={refreshPortfolio} />
      )}
      {showSummary && (
        <div className="space-y-4">
          <OversoldWarning holdings={holdings} />
          {cash.state.status === 'loading' && <SummaryLoading section="dashboard" label="cash" />}
          {cash.state.status === 'error' && (
            <SummaryError
              source="cash"
              message={'Could not load cash. ' + cash.state.message}
              onRetry={cash.reload}
            />
          )}
          <PortfolioOverview
            holdings={holdings}
            balances={balances}
            currency={currency}
            coverage={coverage}
          />
          {noTrades && welcome}
          {noTrades && (
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-semibold">No trades yet.</h2>
              <p className={MUTED_TEXT}>
                Holdings appear after the first trade. Market prices let you track their value and
                returns.
              </p>
              {showSetupLink && <SetupLink />}
            </section>
          )}
          {allPositionsClosed(holdings) && (
            <p className={MUTED_TEXT}>
              All positions are closed.{' '}
              <Link to={ROUTES.holdings + '?closed=1'} className={ACTION_BUTTON}>
                View closed positions
              </Link>
            </p>
          )}
        </div>
      )}
      {!loadingSummary && layout && <PinnedViews layout={layout} />}
      <DashboardCharts
        charts={visible}
        showOnce={showOnce}
        loading={
          loadingSummary && charts?.length !== 0
            ? 'summary'
            : showSummary && charts === null
              ? 'layout'
              : null
        }
        currency={currency}
        coverage={coverage}
        cashCurrencies={balances.map((item) => item.currency)}
      >
        {showMarket && <MarketData id="market-data" coverage={coverage} />}
        <div
          id="portfolio-health"
          role="group"
          aria-label="Portfolio health"
          tabIndex={-1}
          className="scroll-mt-5 rounded-xl"
        >
          <PortfolioHealth onRefresh={refreshDashboard} loadingSummary={loadingSummary} />
        </div>
        {!loadingSummary && <WatchlistHighlights state={watchlist.state} />}
        {!noTrades && welcome}
      </DashboardCharts>
    </PageLayout>
  )
}

export default DashboardPage
