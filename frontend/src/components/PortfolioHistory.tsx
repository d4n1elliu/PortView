import { useCallback, useMemo } from 'react'

import { listPortfolioHistory } from '../api/portfolio'
import type { PortfolioHistoryPoint } from '../api/types'
import { useApiQuery } from '../hooks/useApiQuery'
import { CHART_COLOURS } from '../lib/chartStyle'
import { formatCompactCurrency, formatCurrency, formatDate } from '../lib/format'
import { MUTED_TEXT } from '../lib/styles'
import PriceCoverageNotice from './PriceCoverageNotice'
import Card from './ui/Card'
import LoadState from './ui/LoadState'
import TimeSeriesChart from './ui/TimeSeriesChart'

function PortfolioHistory({ currency }: { currency: string }) {
  const load = useCallback(
    (signal: AbortSignal) => listPortfolioHistory(currency, signal),
    [currency],
  )
  const { state, reload } = useApiQuery(load)
  const points = state.status === 'loaded' ? state.data : []

  return (
    <Card title="Holdings value and cost basis" aside={periodOf(points)}>
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading history…"
        emptyText="No historical valuations are available for these trades."
        isEmpty={(loaded) => loaded.length === 0}
      >
        {(loaded) => <HistoryChart points={loaded} currency={currency} />}
      </LoadState>
    </Card>
  )
}

function HistoryChart({ points, currency }: { points: PortfolioHistoryPoint[]; currency: string }) {
  const dates = useMemo(() => points.map((point) => point.date), [points])
  const unpriced = [...new Set(points.flatMap((point) => point.unpriced ?? []))].sort()
  const carried = [...new Set(points.flatMap((point) => point.carried_forward ?? []))].sort()
  const lines = useMemo(
    () => [
      {
        name: 'Market value',
        values: points.map((point) =>
          point.market_value === null ? null : Number(point.market_value),
        ),
        colour: CHART_COLOURS.primary,
      },
      {
        name: 'Cost basis',
        values: points.map((point) =>
          point.cost_basis === null ? null : Number(point.cost_basis),
        ),
        colour: CHART_COLOURS.reference,
        dashed: true,
      },
    ],
    [points],
  )
  const formatValue = useCallback((value: number) => formatCurrency(value, currency), [currency])
  const formatAxisValue = useCallback(
    (value: number) => formatCompactCurrency(value, currency),
    [currency],
  )

  return (
    <div className="space-y-3">
      <PriceCoverageNotice unpriced={unpriced} carried_forward={carried} />
      {points.some((point) => point.market_value !== null) ? (
        <TimeSeriesChart
          label="Market value and cost basis of the portfolio over time"
          dates={dates}
          lines={lines}
          formatValue={formatValue}
          formatAxisValue={formatAxisValue}
          extraColumns={
            unpriced.length || carried.length
              ? [
                  {
                    header: 'Price coverage',
                    className: 'min-w-40 wrap-anywhere',
                    render: (i) => coverageOf(points[i]),
                  },
                ]
              : []
          }
        />
      ) : (
        <p className={MUTED_TEXT}>No open holdings could be valued on these dates.</p>
      )}
    </div>
  )
}

function coverageOf(point: PortfolioHistoryPoint) {
  const details = []
  if (point.unpriced?.length) details.push('Excluded ' + point.unpriced.join(', '))
  if (point.carried_forward?.length)
    details.push('Earlier close for ' + point.carried_forward.join(', '))
  return details.join(' · ') || 'Complete'
}

/** "18 Nov 2025 – 13 Nov 2026", from the first and last points. */
function periodOf(points: PortfolioHistoryPoint[]): string {
  const first = points.at(0)
  const last = points.at(-1)
  return first && last ? `${formatDate(first.date)} – ${formatDate(last.date)}` : ''
}

export default PortfolioHistory
