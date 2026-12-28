import { useCallback, useMemo, useState } from 'react'

import type { SecurityHistory } from '../../api/types'
import Card from '../../components/ui/Card'
import Checkbox from '../../components/ui/Checkbox'
import LoadError from '../../components/ui/LoadError'
import TimeSeriesChart from '../../components/ui/TimeSeriesChart'
import ViewSwitch from '../../components/ui/ViewSwitch'
import type { QueryState } from '../../hooks/useApiQuery'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { CHART_COLOURS } from '../../lib/chartStyle'
import { formatCount, formatCurrency, formatDate, formatSignedPercent } from '../../lib/format'
import { profitColour } from '../../lib/profit'
import { MUTED_TEXT } from '../../lib/styles'
import { tradeMarkers } from '../../lib/tradeMarkers'
import { PERIODS, priceWindow, type Period } from './history'

interface Props {
  ticker: string
  currency: string
  state: QueryState<SecurityHistory>
  onRetry: () => void
}

export default function PriceHistory({ ticker, currency, state, onRetry }: Props) {
  const [period, setPeriod] = useState<Period>('All')
  const data = state.status === 'loaded' ? state.data : undefined

  return (
    <Card
      title="Price history"
      aside={
        data &&
        data.prices.length > 1 && (
          <ViewSwitch
            label="Price history range"
            options={PERIODS}
            value={period}
            onChange={setPeriod}
          />
        )
      }
    >
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading price history…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={onRetry} />}
      {data && <PriceSeries ticker={ticker} currency={currency} history={data} period={period} />}
    </Card>
  )
}

interface SeriesProps {
  ticker: string
  currency: string
  history: SecurityHistory
  period: Period
}

function PriceSeries({ ticker, currency, history, period }: SeriesProps) {
  const [showTrades, setShowTrades] = useState(true)
  const compact = useMediaQuery('(width < 40rem)')
  const { prices, events } = history
  const format = useCallback((value: number) => formatCurrency(value, currency, 6), [currency])
  const series = useMemo(() => {
    const range = priceWindow(prices, period)
    if (!range) return null
    const markers = tradeMarkers(events, range.prices, currency).map((marker) => ({
      ...marker,
      colour: marker.isSell ? CHART_COLOURS.negative : CHART_COLOURS.buy,
      pointsDown: marker.isSell,
    }))
    const before = events.reduce(
      (sum, event) => (event.trade_date < prices[0].date ? sum + event.count : sum),
      0,
    )
    const lines = [
      {
        name: 'Closing price',
        values: range.prices.map((price) => Number(price.close)),
        colour: CHART_COLOURS.primary,
        shade: 'below' as const,
      },
    ]
    return { ...range, dates: range.prices.map((price) => price.date), lines, markers, before }
  }, [prices, events, period, currency])

  if (!series) {
    return (
      <p className={MUTED_TEXT}>
        No closing prices are stored for {ticker} yet. The chart needs at least two closes.
      </p>
    )
  }

  const { first, last, low, high, change, dates, lines, markers, before } = series
  if (dates.length === 1) {
    return (
      <div aria-live="polite" className="space-y-2 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 tabular-nums">
          <time dateTime={first}>{formatDate(first)}</time>
          <strong>{format(low)}</strong>
        </div>
        <p className="text-slate-600">One close in this range</p>
      </div>
    )
  }
  const label = 'Closing price of ' + ticker + ' · ' + formatDate(first) + ' – ' + formatDate(last)
  return (
    <>
      <div
        aria-live="polite"
        className="mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-sm tabular-nums"
      >
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-slate-600">
            <time dateTime={first}>{formatDate(first)}</time> –{' '}
            <time dateTime={last}>{formatDate(last)}</time>
          </span>
          {change !== null && (
            <span className={'font-semibold ' + profitColour(change)}>
              <span className="sr-only">Price change </span>
              {formatSignedPercent(change)}
            </span>
          )}
        </p>
        <p className="flex flex-wrap gap-x-4 text-slate-600">
          <span>
            Low <strong className="font-medium text-slate-900">{format(low)}</strong>
          </span>
          <span>
            High <strong className="font-medium text-slate-900">{format(high)}</strong>
          </span>
        </p>
      </div>
      <TimeSeriesChart
        label={label}
        dates={dates}
        lines={lines}
        markers={showTrades ? markers : undefined}
        fitValueAxis
        formatValue={format}
        formatAxisValue={format}
        renderFigure={
          compact
            ? (index) => (
                <div className="space-y-1 py-3 tabular-nums wrap-anywhere">
                  <div className="flex flex-wrap justify-between gap-2">
                    <time dateTime={dates[index]}>{formatDate(dates[index])}</time>
                    <strong>{format(lines[0].values[index])}</strong>
                  </div>
                  {showTrades &&
                    markers
                      .filter((marker) => marker.date === dates[index])
                      .map((marker) => (
                        <p className="text-slate-600" key={marker.label}>
                          {marker.label}
                        </p>
                      ))}
                </div>
              )
            : undefined
        }
      >
        {markers.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 text-sm text-slate-700">
            <Checkbox label="Show trades" checked={showTrades} onChange={setShowTrades} />
            {showTrades && (
              <>
                <span>
                  <span aria-hidden="true" className="text-emerald-700">
                    ▲
                  </span>{' '}
                  Buy
                </span>
                <span>
                  <span aria-hidden="true" className="text-red-700">
                    ▼
                  </span>{' '}
                  Sell
                </span>
              </>
            )}
          </div>
        )}
      </TimeSeriesChart>
      <p className="mt-1 text-xs leading-relaxed text-slate-600">
        Closing prices reflect recorded splits.
        {showTrades &&
          markers.length > 0 &&
          ' Trades show original units and prices. On dates without a close, markers use the previous close.'}
        {period === 'All' &&
          before > 0 &&
          ' ' +
            formatCount(before, 'trade', 'trades') +
            (before === 1 ? ' predates' : ' predate') +
            ' the first close.'}
      </p>
    </>
  )
}
