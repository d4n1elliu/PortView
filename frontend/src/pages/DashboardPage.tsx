import { Link } from 'react-router'

import { listHoldings } from '../api/holdings'
import type { Holding } from '../api/types'
import Alert from '../components/Alert'
import Card from '../components/Card'
import LoadError from '../components/LoadError'
import OversoldWarning from '../components/OversoldWarning'
import PageLayout from '../components/PageLayout'
import PortfolioHistory from '../components/PortfolioHistory'
import PortfolioPerformance from '../components/PortfolioPerformance'
import RankedBarChart from '../components/RankedBarChart'
import type { RankedBar } from '../components/RankedBarChart'
import ValuationSummary from '../components/ValuationSummary'
import { useApiQuery } from '../hooks/useApiQuery'
import { formatCount, formatCurrency, formatPercent, formatProfit } from '../lib/format'
import { MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { allPositionsClosed, commonCurrency } from '../lib/holdings'
import {
  countUnpriced,
  latestPriceDate,
  pricesAsAt,
  sectorAllocation,
  summariseProfit,
  summariseValuation,
  valuedHoldings,
} from '../lib/valuation'
import type { SectorShare, ValuedHolding } from '../lib/valuation'
import { ROUTES } from '../routes'

function loadAllHoldings(signal: AbortSignal) {
  return listHoldings({ includeClosed: true }, signal)
}

function DashboardPage() {
  const { state, reload } = useApiQuery(loadAllHoldings)

  return (
    <PageLayout title="Dashboard">
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading dashboard…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && (
        <>
          <OversoldWarning holdings={state.data} />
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
          Import trades
        </Link>{' '}
        to get started.
      </p>
    )
  }

  const currency = commonCurrency(allHoldings)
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
      {currency === null ? (
        <Alert variant="warning">
          The positions use more than one currency, so they cannot be added together.
        </Alert>
      ) : (
        <PortfolioResults allHoldings={allHoldings} currency={currency} />
      )}
    </>
  )
}

function PortfolioResults({ allHoldings, currency }: { allHoldings: Holding[]; currency: string }) {
  const priced = valuedHoldings(allHoldings)
  const unpricedCount = countUnpriced(allHoldings)
  // If all open positions lack prices, the market value is unknown.
  const summary = priced.length === 0 && unpricedCount > 0 ? null : summariseValuation(priced)

  return (
    <>
      {summary === null && <p className={MUTED_TEXT}>No open positions have a recorded price.</p>}
      {priced.length > 0 && unpricedCount > 0 && (
        <Alert variant="warning">
          Market value and unrealised P&L exclude{' '}
          {formatCount(unpricedCount, 'open position', 'open positions')} without a stored price.
        </Alert>
      )}

      <ValuationSummary
        summary={summary}
        profit={summariseProfit(allHoldings)}
        currency={currency}
      />

      <PortfolioPerformance />

      <PortfolioHistory currency={currency} />

      {priced.length > 0 && <PositionCharts holdings={priced} currency={currency} />}
    </>
  )
}

function PositionCharts({ holdings, currency }: { holdings: ValuedHolding[]; currency: string }) {
  const priceDateLabel = pricesAsAt(latestPriceDate(holdings))

  return (
    <>
      <Card title="Sector allocation" aside={priceDateLabel}>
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
