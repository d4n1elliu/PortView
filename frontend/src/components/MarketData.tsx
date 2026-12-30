import type { Holding } from '../api/types'
import { formatCount, formatDate } from '../lib/format'
import type { PriceCoverage } from '../lib/valuation'
import Badge from './ui/Badge'
import TickerLink from './TickerLink'

function PriceIssues({ label, holdings }: { label: string; holdings: Holding[] }) {
  if (!holdings.length) return null

  return (
    <div className="flex flex-col items-baseline gap-1 @min-[16rem]/market:flex-row @min-[16rem]/market:gap-3">
      <span className="w-16 shrink-0 font-medium">{label}</span>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {holdings.map(({ ticker, price_date }) => (
          <li key={ticker}>
            <TickerLink ticker={ticker} />
            {price_date && <span className="text-slate-600"> · {formatDate(price_date)}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

function CoverageBadge({ coverage }: { coverage: PriceCoverage }) {
  if (!coverage.priced.length) return <Badge tone="negative">No prices</Badge>
  if (coverage.partial) return <Badge tone="warning">Partial valuation</Badge>
  if (coverage.stale.length) return <Badge tone="warning">Stale prices</Badge>
  return <Badge tone="positive">Up to date</Badge>
}

function MarketData({
  coverage,
  compact = false,
  id,
}: {
  coverage: PriceCoverage
  compact?: boolean
  id?: string
}) {
  const { total, current, stale, missing, priced, dates, partial } = coverage
  if (!total) return null
  if (compact && current === total) {
    return (
      <section
        aria-label="Market data"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-sm text-slate-600"
      >
        <CoverageBadge coverage={coverage} />
        <span className="max-sm:sr-only">
          {formatCount(current, 'position', 'positions')} priced
        </span>
        <span className="ml-auto">{dates}</span>
      </section>
    )
  }

  const segments = [
    { label: 'Current', count: current, colour: 'bg-emerald-600' },
    { label: 'Stale', count: stale.length, colour: 'bg-amber-500' },
    { label: 'Missing', count: missing.length, colour: 'bg-red-500' },
  ]

  const issues = (
    <div className="space-y-1.5">
      <PriceIssues label="Missing" holdings={missing} />
      <PriceIssues label="Stale" holdings={stale} />
    </div>
  )

  return (
    <section
      aria-label="Market data"
      id={id}
      tabIndex={id ? -1 : undefined}
      className="@container/market scroll-mt-5 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700 sm:px-5"
    >
      <div className="grid items-center gap-3 @2xl/market:grid-cols-2 @2xl/market:gap-8">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 @2xl/market:justify-start">
            <h2 className="text-base font-semibold text-slate-900">Market data</h2>
            <CoverageBadge coverage={coverage} />
          </div>
          <p className="mt-1">
            {priced.length} of {formatCount(total, 'open position', 'open positions')} priced
            {dates && (
              <span className="block text-slate-600 @min-[26rem]/market:inline">
                <span className="hidden @min-[26rem]/market:inline"> · </span>
                {dates}
              </span>
            )}
          </p>
        </div>
        <div>
          <div aria-hidden="true" className="flex h-1.5 overflow-hidden rounded-full">
            {segments.map(({ label, count, colour }) => (
              <div key={label} className={colour} style={{ flex: count }} />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap justify-between gap-2 text-xs tabular-nums @lg/market:text-sm">
            {segments.map(({ label, count, colour }) => (
              <li key={label} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={`size-2 rounded-full ${colour}`} />
                {label} <strong>{count}</strong>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {(missing.length > 0 || stale.length > 0) && (
        <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
          {missing.length + stale.length > 5 ? (
            <details>
              <summary className="cursor-pointer font-medium">
                Review {missing.length + stale.length} affected positions
              </summary>
              <div className="mt-2">{issues}</div>
            </details>
          ) : (
            issues
          )}
          <p className="text-slate-600">
            {stale.length > 0 && 'Valuations include closes more than three weekdays old. '}
            {partial &&
              'Unpriced positions are excluded from market value and weights. Total P&L is unavailable.'}
            {!priced.length && 'No open positions have a recorded price.'}
          </p>
        </div>
      )}
    </section>
  )
}

export default MarketData
