import { useState } from 'react'
import { Link } from 'react-router'

import { listHoldings } from '../api/holdings'
import type { Holding } from '../api/types'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import LoadError from '../components/ui/LoadError'
import MarketData from '../components/MarketData'
import OversoldWarning from '../components/OversoldWarning'
import ValuationSummary from '../components/ValuationSummary'
import CashOverview from '../features/cash/CashOverview'
import { getCashBalances } from '../features/cash/api'
import { getLayout, type ChartId, type Layout } from '../features/dashboard/api'
import DashboardCharts from '../features/dashboard/DashboardCharts'
import LayoutEditor from '../features/dashboard/LayoutEditor'
import PinnedViews from '../features/dashboard/PinnedViews'
import { defaultCharts } from '../features/dashboard/layout'
import PortfolioHealth from '../features/health/PortfolioHealth'
import SetupLink from '../features/onboarding/SetupLink'
import WelcomeBanner from '../features/onboarding/WelcomeBanner'
import WatchlistHighlights from '../features/watchlist/WatchlistHighlights'
import { getWatchlist, unreadPriceAlerts } from '../features/watchlist/api'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { formatCount } from '../lib/format'
import { allPositionsClosed, commonCurrency } from '../lib/holdings'
import { MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { priceCoverage, summariseProfit, summariseValuation } from '../lib/valuation'
import { ROUTES } from '../routes'

function loadAllHoldings(signal: AbortSignal) {
  return listHoldings({ includeClosed: true }, signal)
}

function DashboardPage() {
  const { state, reload } = useApiQuery(loadAllHoldings)
  const preferences = useApiQuery(getLayout)
  const [applied, setApplied] = useState<Layout>()
  const [editing, setEditing] = useState(false)
  const layout = applied ?? (preferences.state.status === 'loaded' ? preferences.state.data : null)
  const watchlist = useApiQuery(getWatchlist)
  const alerts = useApiQuery(unreadPriceAlerts)

  function refreshDashboard() {
    reload()
    setApplied(undefined)
    preferences.reload()
    watchlist.reload()
    alerts.reload()
  }

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto flex min-w-0 flex-1 flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          {alerts.state.status === 'loaded' && alerts.state.data > 0 && (
            <Link
              className="rounded-full bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
              to={ROUTES.priceAlerts + '?unread=1'}
            >
              {formatCount(alerts.state.data, 'unread price alert', 'unread price alerts')}
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 max-md:order-last max-md:w-full">
          <Link className={TEXT_LINK + ' text-sm'} to={ROUTES.reports}>
            Portfolio reports
          </Link>
          <Link
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100"
            to={ROUTES.statement}
          >
            Portfolio statement
          </Link>
        </div>
        {layout?.can_manage && (
          <Button
            variant="secondary"
            aria-haspopup="dialog"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-2"
            aria-label="Customise dashboard"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            >
              <path d="M2 6h3m4 0h9M2 14h9m4 0h3" />
              <circle cx="7" cy="6" r="2" />
              <circle cx="13" cy="14" r="2" />
            </svg>
            Customise
          </Button>
        )}
      </div>
      {layout?.welcome_dismissed === false && <WelcomeBanner personal={layout.can_manage} />}
      {layout && <PinnedViews layout={layout} />}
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
      <PortfolioHealth onRefresh={refreshDashboard} />
      <WatchlistHighlights state={watchlist.state} />
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading dashboard…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && (
        <Overview
          holdings={state.data}
          showSetupLink={layout?.welcome_dismissed ?? preferences.state.status === 'error'}
          charts={layout?.charts ?? (preferences.state.status === 'error' ? defaultCharts : null)}
        />
      )}
    </PageLayout>
  )
}

interface OverviewProps {
  holdings: Holding[]
  charts: ChartId[] | null
  showSetupLink: boolean
}

function Overview({ holdings, charts, showSetupLink }: OverviewProps) {
  const cash = useApiQuery(getCashBalances)
  const currency = commonCurrency(holdings)
  const coverage = priceCoverage(holdings)
  const { priced, total } = coverage
  const summary =
    currency === null || (priced.length === 0 && total > 0) ? null : summariseValuation(priced)

  return (
    <>
      <OversoldWarning holdings={holdings} />
      {cash.state.status === 'loading' && <p className={MUTED_TEXT}>Loading cash…</p>}
      {cash.state.status === 'error' && (
        <LoadError message={'Could not load cash. ' + cash.state.message} onRetry={cash.reload} />
      )}
      {cash.state.status === 'loaded' && (
        <CashOverview holdings={holdings} balances={cash.state.data} />
      )}
      {holdings.length === 0 ? (
        <p className={MUTED_TEXT}>No trades yet. {showSetupLink && <SetupLink />}</p>
      ) : (
        <>
          {allPositionsClosed(holdings) && (
            <p className={MUTED_TEXT}>
              All positions are closed.{' '}
              <Link to={ROUTES.holdings + '?closed=1'} className={TEXT_LINK}>
                View closed positions
              </Link>
            </p>
          )}
          <MarketData coverage={coverage} />
          {currency === null ? (
            <Alert variant="warning">
              The positions use more than one currency, so they cannot be added together.
            </Alert>
          ) : (
            <ValuationSummary
              summary={summary}
              profit={summariseProfit(holdings)}
              currency={currency}
            />
          )}
        </>
      )}
      {charts === null ? (
        <p role="status" className={MUTED_TEXT}>
          Loading dashboard layout…
        </p>
      ) : (
        <DashboardCharts
          charts={charts}
          currency={currency}
          coverage={coverage}
          cashCurrencies={
            cash.state.status === 'loaded' ? cash.state.data.map((item) => item.currency) : []
          }
        />
      )}
    </>
  )
}

export default DashboardPage
