import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'

import { listHoldings } from '../api/holdings'
import type { Holding } from '../api/types'
import Alert from '../components/ui/Alert'
import Card from '../components/ui/Card'
import LoadError from '../components/ui/LoadError'
import MarketData from '../components/MarketData'
import OversoldWarning from '../components/OversoldWarning'
import PortfolioHistory from '../components/PortfolioHistory'
import PortfolioPerformance from '../components/PortfolioPerformance'
import RankedBarChart from '../components/ui/RankedBarChart'
import type { RankedBar } from '../components/ui/RankedBarChart'
import ValuationSummary from '../components/ValuationSummary'
import CashOverview from '../features/cash/CashOverview'
import PortfolioHealth from '../features/health/PortfolioHealth'
import WatchlistHighlights from '../features/watchlist/WatchlistHighlights'
import { getWatchlist, unreadPriceAlerts } from '../features/watchlist/api'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { formatCount, formatCurrency, formatPercent, formatProfit } from '../lib/format'
import { MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { allPositionsClosed, commonCurrency } from '../lib/holdings'
import {
  priceCoverage,
  sectorAllocation,
  summariseProfit,
  summariseValuation,
} from '../lib/valuation'
import type { PriceCoverage, SectorShare, ValuedHolding } from '../lib/valuation'
import { ROUTES } from '../routes'

function loadAllHoldings(signal: AbortSignal) {
  return listHoldings({ includeClosed: true }, signal)
}

function DashboardPage() {
  const { state, reload } = useApiQuery(loadAllHoldings)
  const watchlist = useApiQuery(getWatchlist)
  const alerts = useApiQuery(unreadPriceAlerts)

  function refreshDashboard() {
    reload()
    watchlist.reload()
    alerts.reload()
  }

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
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
        <div className="flex flex-wrap items-center gap-3">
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
      </div>
      <PortfolioHealth onRefresh={refreshDashboard} />
      <WatchlistHighlights state={watchlist.state} />
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading dashboard…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && (
        <>
          <OversoldWarning holdings={state.data} />
          <CashOverview holdings={state.data} />
          <Valuation allHoldings={state.data} />
        </>
      )}
    </PageLayout>
  )
}

function Valuation({ allHoldings }: { allHoldings: Holding[] }) {
  if (allHoldings.length === 0) {
    return (
      <p className={MUTED_TEXT}>
        No trades yet.{' '}
        <Link to={ROUTES.trades} className={TEXT_LINK}>
          Record or import trades
        </Link>{' '}
        to get started.
      </p>
    )
  }

  const currency = commonCurrency(allHoldings)
  const coverage = priceCoverage(allHoldings)
  return (
    <>
      {allPositionsClosed(allHoldings) && (
        <p className={MUTED_TEXT}>
          All positions are closed.{' '}
          <Link to={`${ROUTES.holdings}?closed=1`} className={TEXT_LINK}>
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
        <PortfolioResults allHoldings={allHoldings} currency={currency} coverage={coverage} />
      )}
    </>
  )
}

interface ResultsProps {
  allHoldings: Holding[]
  currency: string
  coverage: PriceCoverage
}

function PortfolioResults({ allHoldings, currency, coverage }: ResultsProps) {
  const { hash, key } = useLocation()
  const openRisk = hash === '#drawdown'
  const performance = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (openRisk) {
      performance.current?.focus()
      performance.current?.scrollIntoView?.()
    }
  }, [openRisk, key])
  const { priced, total } = coverage
  const summary = priced.length === 0 && total > 0 ? null : summariseValuation(priced)

  return (
    <>
      <ValuationSummary
        summary={summary}
        profit={summariseProfit(allHoldings)}
        currency={currency}
      />

      <div ref={performance} id="drawdown" tabIndex={-1} className="scroll-mt-5">
        <PortfolioPerformance
          key={openRisk ? key : 'default'}
          currency={currency}
          openRisk={openRisk}
        />
      </div>

      <PortfolioHistory currency={currency} />

      {priced.length > 0 && <PositionCharts coverage={coverage} currency={currency} />}
    </>
  )
}

function PositionCharts({ coverage, currency }: { coverage: PriceCoverage; currency: string }) {
  const { priced: holdings, dates, partial } = coverage
  const priceDateLabel = partial ? `Priced positions only · ${dates}` : dates

  return (
    <>
      <Card
        title="Sector allocation"
        aside={
          <span className="flex flex-wrap gap-x-3">
            <span>{priceDateLabel}</span>
            <Link className={TEXT_LINK} to={ROUTES.allocation}>
              View allocation
            </Link>
          </span>
        }
      >
        <RankedBarChart
          label="Share of market value in each sector"
          bars={sectorAllocation(holdings).map((share) => sectorBar(share, currency))}
        />
      </Card>

      <Card title="Unrealised P&L by holding" aside={priceDateLabel}>
        <RankedBarChart
          label="Unrealised profit or loss of each holding"
          bars={byLargestGain(holdings).map(pnlBar)}
        />
      </Card>
    </>
  )
}

function sectorBar(share: SectorShare, currency: string): RankedBar {
  return {
    name: share.sector,
    value: share.weight,
    valueLabel: formatPercent(share.weight),
    tooltipLabel: `${formatPercent(share.weight)} · ${formatCurrency(share.marketValue, currency)}`,
  }
}

function pnlBar(holding: ValuedHolding): RankedBar {
  return {
    name: holding.ticker,
    value: Number(holding.unrealised_pnl),
    valueLabel: formatProfit(holding.unrealised_pnl, holding.currency),
  }
}

function byLargestGain(holdings: ValuedHolding[]): ValuedHolding[] {
  return [...holdings].sort((a, b) => Number(b.unrealised_pnl) - Number(a.unrealised_pnl))
}

export default DashboardPage
