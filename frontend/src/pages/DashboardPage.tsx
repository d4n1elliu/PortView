import { useState } from 'react'
import { Link } from 'react-router'

import { listHoldings } from '../api/holdings'
import LoadError from '../components/ui/LoadError'
import { StatTilesLoading } from '../components/ui/StatTiles'
import SummaryLoading from '../components/ui/SummaryLoading'
import MarketData from '../components/MarketData'
import OversoldWarning from '../components/OversoldWarning'
import { getCashBalances } from '../features/cash/api'
import { getLayout, type Layout } from '../features/dashboard/api'
import DashboardCharts from '../features/dashboard/DashboardCharts'
import DashboardHeader from '../features/dashboard/DashboardHeader'
import LayoutEditor from '../features/dashboard/LayoutEditor'
import PinnedViews from '../features/dashboard/PinnedViews'
import PortfolioOverview from '../features/dashboard/PortfolioOverview'
import { defaultCharts } from '../features/dashboard/layout'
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
          <div
            aria-hidden="true"
            className="grid h-38 content-center gap-3 rounded-lg border border-slate-200 bg-white px-6 md:h-26 lg:h-20"
          >
            <div className="h-3 w-32 rounded bg-slate-200" />
            <div className="h-3 w-2/5 rounded bg-slate-100" />
          </div>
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
          {holdings.length === 0 && (
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-semibold">No trades yet.</h2>
              <p className={MUTED_TEXT}>
                Your first trade will add holdings to this dashboard. Position values and returns
                appear when prices are available.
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
          <MarketData coverage={coverage} />
        </div>
      )}
      <PortfolioHealth onRefresh={refreshDashboard} loadingSummary={loadingSummary} />
      {!loadingSummary && (
        <>
          <WatchlistHighlights state={watchlist.state} />
          {layout && <PinnedViews layout={layout} />}
          {layout?.welcome_dismissed === false && <WelcomeBanner personal={layout.can_manage} />}
        </>
      )}
      {loadingSummary && charts?.length !== 0 && (
        <div
          aria-hidden="true"
          className="h-64 space-y-5 rounded-xl border border-slate-200 bg-white p-6"
        >
          <div className="h-4 w-1/3 rounded bg-slate-200" />
          <div className="h-40 rounded-lg bg-slate-50" />
        </div>
      )}
      {showSummary && charts === null && (
        <p
          role="status"
          className={MUTED_TEXT + ' min-h-64 rounded-xl border border-slate-200 bg-white p-6'}
        >
          Loading dashboard layout…
        </p>
      )}
      {showSummary && charts !== null && (
        <DashboardCharts
          charts={charts}
          currency={currency}
          coverage={coverage}
          cashCurrencies={balances.map((item) => item.currency)}
        />
      )}
    </PageLayout>
  )
}

export default DashboardPage
