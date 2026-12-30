import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'

import PortfolioHistory from '../../components/PortfolioHistory'
import PortfolioPerformance from '../../components/PortfolioPerformance'
import PortfolioValueHistory from '../../components/PortfolioValueHistory'
import Card from '../../components/ui/Card'
import RankedBarChart, { type RankedBar } from '../../components/ui/RankedBarChart'
import { formatCurrency, formatPercent, formatProfit } from '../../lib/format'
import { ACTION_BUTTON, MUTED_TEXT } from '../../lib/styles'
import {
  sectorAllocation,
  type PriceCoverage,
  type SectorShare,
  type ValuedHolding,
} from '../../lib/valuation'
import { ROUTES } from '../../routes'
import type { ChartId } from './api'
import { chartNames, chartTarget } from './layout'

interface Props {
  charts: ChartId[]
  showOnce: boolean
  loading: 'summary' | 'layout' | null
  children: ReactNode
  currency: string | null
  cashCurrencies: string[]
  coverage: PriceCoverage
}

export default function DashboardCharts({
  charts,
  showOnce,
  loading,
  children,
  currency,
  cashCurrencies,
  coverage,
}: Props) {
  const { hash, key } = useLocation()
  const openRisk = hash === '#drawdown' && charts.includes('performance')
  const performance = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (openRisk) {
      performance.current?.focus()
      performance.current?.scrollIntoView?.()
    }
  }, [openRisk, key])

  const { priced, dates, partial } = coverage
  const priceDates = partial ? `Priced positions only · ${dates}` : dates

  function content(id: ChartId) {
    if (id === 'value_history') return <PortfolioValueHistory currencies={cashCurrencies} />
    if (!currency) return null
    if (id === 'performance') {
      return (
        <>
          {showOnce && (
            <p className={MUTED_TEXT + ' mb-2'}>
              Showing risk and drawdown for this link. Your saved layout is unchanged.
            </p>
          )}
          <PortfolioPerformance
            key={openRisk ? key : 'default'}
            currency={currency}
            openRisk={openRisk}
          />
        </>
      )
    }
    if (id === 'holdings_history') return <PortfolioHistory currency={currency} />
    if (id === 'sector_allocation') {
      return (
        <Card
          title={chartNames[id]}
          aside={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span>{priceDates}</span>
              <Link className={ACTION_BUTTON} to={ROUTES.allocation}>
                View allocation
              </Link>
            </span>
          }
        >
          <RankedBarChart
            label="Share of market value in each sector"
            bars={sectorAllocation(priced).map((share) => sectorBar(share, currency))}
          />
        </Card>
      )
    }
    return (
      <Card title={chartNames[id]} aside={priceDates}>
        <RankedBarChart
          label="Unrealised profit or loss of each holding"
          bars={byLargestGain(priced).map(pnlBar)}
        />
      </Card>
    )
  }

  function panel(id: ChartId) {
    return (
      <div
        key={id}
        ref={id === 'performance' ? performance : undefined}
        id={chartTarget(id)}
        tabIndex={-1}
        role="group"
        aria-label={chartNames[id]}
        className="min-w-0 scroll-mt-5 rounded-xl"
      >
        {content(id)}
      </div>
    )
  }

  // Only pair the value chart with the checks if it leads the user's saved layout.
  const lead = charts[0] === 'value_history'
  return (
    <>
      <div className="@container/charts">
        <div
          className={
            'grid min-w-0 grid-cols-1 items-start gap-4' +
            (lead || loading
              ? ' @min-[60rem]/charts:grid-cols-[minmax(0,1fr)_minmax(21rem,32%)]'
              : '')
          }
        >
          {loading === 'summary' && (
            <div
              aria-hidden="true"
              className="h-96 space-y-5 rounded-xl border border-slate-200 bg-white p-6"
            >
              <div className="h-4 w-1/3 rounded bg-slate-200" />
              <div className="h-64 rounded-lg bg-slate-50" />
            </div>
          )}
          {loading === 'layout' && (
            <p
              role="status"
              className={MUTED_TEXT + ' min-h-96 rounded-xl border border-slate-200 bg-white p-6'}
            >
              Loading dashboard layout…
            </p>
          )}
          {lead && panel('value_history')}
          <div className="min-w-0 space-y-4">{children}</div>
        </div>
      </div>
      {(lead ? charts.slice(1) : charts).map(panel)}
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
