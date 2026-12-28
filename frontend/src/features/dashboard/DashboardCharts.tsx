import { useEffect, useRef } from 'react'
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
import { chartNames } from './layout'

interface Props {
  charts: ChartId[]
  currency: string | null
  cashCurrencies: string[]
  coverage: PriceCoverage
}

export default function DashboardCharts({ charts, currency, cashCurrencies, coverage }: Props) {
  const { hash, key } = useLocation()
  const openRisk = hash === '#drawdown'
  const showOnce = openRisk && !charts.includes('performance')
  const order: ChartId[] = showOnce ? ['performance', ...charts] : charts
  const performance = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (openRisk) {
      performance.current?.focus()
      performance.current?.scrollIntoView?.()
    }
  }, [openRisk, key])

  const { priced, dates, partial } = coverage
  const priceDates = partial ? `Priced positions only · ${dates}` : dates

  return order.map((id) => {
    if (id === 'value_history') {
      return (
        cashCurrencies.length > 0 && <PortfolioValueHistory key={id} currencies={cashCurrencies} />
      )
    }
    if (!currency) return null
    if (id === 'performance') {
      return (
        <div key={id} ref={performance} id="drawdown" tabIndex={-1} className="scroll-mt-5">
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
        </div>
      )
    }
    if (id === 'holdings_history') return <PortfolioHistory key={id} currency={currency} />
    if (!priced.length) return null
    if (id === 'sector_allocation') {
      return (
        <Card
          key={id}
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
      <Card key={id} title={chartNames[id]} aside={priceDates}>
        <RankedBarChart
          label="Unrealised profit or loss of each holding"
          bars={byLargestGain(priced).map(pnlBar)}
        />
      </Card>
    )
  })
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
