import type { SecurityPrice, TradeMarker } from '../api/types'
import { formatCount, formatDate, formatQuantity } from './format'
import { formatTradePrice } from './trades'

function describe(event: TradeMarker, currency: string) {
  const verb = event.side === 'SELL' ? 'Sold' : 'Bought'
  const low = formatTradePrice(event.min_price, currency)
  const high = formatTradePrice(event.max_price, currency)
  const price = low === high ? low : low + '–' + high
  const count = event.count > 1 ? ' across ' + formatCount(event.count, 'trade', 'trades') : ''
  return `${verb} ${formatQuantity(event.quantity)} at ${price}${count} on ${formatDate(event.trade_date)}`
}

export function tradeMarkers(events: TradeMarker[], prices: SecurityPrice[], currency: string) {
  let index = -1
  const oldestFirst = [...events].sort((a, b) => a.trade_date.localeCompare(b.trade_date))
  const markers = new Map<string, { date: string; value: number; label: string; isSell: boolean }>()
  for (const event of oldestFirst) {
    // A missing close can use a prior price, never a subsequent one.
    while (index + 1 < prices.length && prices[index + 1].date <= event.trade_date) index++
    if (index < 0) continue
    const price = prices[index]
    const key = price.date + event.side
    const existing = markers.get(key)
    const label = describe(event, currency)
    if (existing) {
      existing.label += ' · ' + label
      continue
    }
    markers.set(key, {
      date: price.date,
      value: Number(price.close),
      label,
      isSell: event.side === 'SELL',
    })
  }
  return [...markers.values()]
}
