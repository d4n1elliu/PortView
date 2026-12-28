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
  return oldestFirst.flatMap((event) => {
    // A missing close can use a prior price, never a subsequent one.
    while (index + 1 < prices.length && prices[index + 1].date <= event.trade_date) index++
    if (index < 0) return []
    const price = prices[index]
    return {
      date: price.date,
      value: Number(price.close),
      label: describe(event, currency),
      isSell: event.side === 'SELL',
    }
  })
}
