import { useCallback, useMemo } from 'react'

import type { SecurityPrice, TradeMarker } from '../api/types'
import { CHART_COLOURS } from '../lib/chartStyle'
import { formatCurrency } from '../lib/format'
import { tradeMarkers } from '../lib/tradeMarkers'
import TimeSeriesChart from './ui/TimeSeriesChart'

interface PriceChartProps {
  ticker: string
  currency: string
  prices: SecurityPrice[]
  events: TradeMarker[]
}

function PriceChart({ ticker, currency, prices, events }: PriceChartProps) {
  const dates = useMemo(() => prices.map((price) => price.date), [prices])
  const lines = useMemo(
    () => [
      {
        name: 'Closing price',
        values: prices.map((price) => Number(price.close)),
        colour: CHART_COLOURS.primary,
      },
    ],
    [prices],
  )
  const markers = useMemo(
    () =>
      tradeMarkers(events, prices, currency).map((marker) => ({
        ...marker,
        colour: marker.isSell ? CHART_COLOURS.negative : CHART_COLOURS.buy,
        pointsDown: marker.isSell,
      })),
    [events, prices, currency],
  )
  const formatValue = useCallback((value: number) => formatCurrency(value, currency, 6), [currency])

  return (
    <TimeSeriesChart
      label={`Closing price of ${ticker} over time, with the trades marked`}
      dates={dates}
      lines={lines}
      markers={markers}
      formatValue={formatValue}
      formatAxisValue={formatValue}
    />
  )
}

export default PriceChart
