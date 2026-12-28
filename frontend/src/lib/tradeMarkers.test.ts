import { describe, expect, it } from 'vitest'

import type { SecurityPrice, TradeMarker, TradeSide } from '../api/types'
import { tradeMarkers } from './tradeMarkers'

const PRICES: SecurityPrice[] = [
  { date: '2026-11-13', close: '41.000000' },
  { date: '2026-11-16', close: '42.500000' },
]

function trade(tradeDate: string, side: TradeSide = 'BUY'): TradeMarker {
  return {
    trade_date: tradeDate,
    side,
    count: 1,
    quantity: '400.000000',
    min_price: '41.850000',
    max_price: '41.850000',
  }
}

describe('tradeMarkers', () => {
  it("puts a trade on its date's closing price and describes it", () => {
    expect(tradeMarkers([trade('2026-11-16', 'SELL')], PRICES, 'AUD')).toEqual([
      { date: '2026-11-16', value: 42.5, label: 'Sold 400 at $41.85 on 16 Nov 2026', isSell: true },
    ])
  })

  it('shows the quantity, price range and count across same-day trades', () => {
    const event = { ...trade('2026-11-13'), count: 501, max_price: '42.123456' }
    const [marker] = tradeMarkers([event], PRICES, 'AUD')
    expect(marker.label).toBe('Bought 400 at $41.85–$42.123456 across 501 trades on 13 Nov 2026')
  })

  it('uses the latest earlier price for a trade on a day with none', () => {
    const [marker] = tradeMarkers([trade('2026-11-14')], PRICES, 'AUD')

    expect(marker.date).toBe('2026-11-13')
    expect(marker.value).toBe(41)
    expect(marker.label).toBe('Bought 400 at $41.85 on 14 Nov 2026')
  })

  it('leaves out a trade from before the first price', () => {
    expect(tradeMarkers([trade('2026-11-12')], PRICES, 'AUD')).toEqual([])
  })

  it('keeps all execution dates visible when multiple trades use the same close', () => {
    const markers = tradeMarkers(
      [trade('2026-11-14'), trade('2026-11-13'), trade('2026-11-14', 'SELL')],
      PRICES,
      'AUD',
    )
    expect(markers).toHaveLength(2)
    expect(markers[0].label).toBe(
      'Bought 400 at $41.85 on 13 Nov 2026 · Bought 400 at $41.85 on 14 Nov 2026',
    )
    expect(markers[1].label).toBe('Sold 400 at $41.85 on 14 Nov 2026')
  })

  it('lists the markers oldest first, whatever order the trades are in', () => {
    const markers = tradeMarkers([trade('2026-11-16'), trade('2026-11-13')], PRICES, 'AUD')

    expect(markers.map((marker) => marker.date)).toEqual(['2026-11-13', '2026-11-16'])
  })
})
