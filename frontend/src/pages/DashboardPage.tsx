import { useState } from 'react'
import { Link } from 'react-router'

import { listHoldings } from '../api/holdings'
import LoadError from '../components/ui/LoadError'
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
        unread={alerts.state.status === 'loaded' ? alerts.state.data : 0}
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
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading dashboard…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={refreshPortfolio} />}
      {state.status === 'loaded' && (
        <div className="space-y-4">
          <OversoldWarning holdings={holdings} />
          {cash.state.status === 'loading' && <p className={MUTED_TEXT}>Loading cash…</p>}
          {cash.state.status === 'error' && (
            <LoadError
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
            <p className={MUTED_TEXT}>No trades yet. {showSetupLink && <SetupLink />}</p>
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
      <PortfolioHealth onRefresh={refreshDashboard} />
      <WatchlistHighlights state={watchlist.state} />
      {layout && <PinnedViews layout={layout} />}
      {layout?.welcome_dismissed === false && <WelcomeBanner personal={layout.can_manage} />}
      {state.status === 'loaded' &&
        (charts === null ? (
          <p role="status" className={MUTED_TEXT}>
            Loading dashboard layout…
          </p>
        ) : (
          <DashboardCharts
            charts={charts}
            currency={currency}
            coverage={coverage}
            cashCurrencies={balances.map((item) => item.currency)}
          />
        ))}
    </PageLayout>
  )
}

export default DashboardPage
