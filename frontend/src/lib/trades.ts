import type { TradeSide, TradeSortKey } from '../api/types'
import { formatCurrency } from './format'
import type { SortBy } from './sorting'

export interface TradeFilters {
  ticker: string
  side: TradeSide | ''
  dateFrom: string
  dateTo: string
}

export const NO_TRADE_FILTERS: TradeFilters = { ticker: '', side: '', dateFrom: '', dateTo: '' }

export const NEWEST_FIRST: SortBy<TradeSortKey> = { key: 'trade_date', direction: 'descending' }

export const TRADE_SIDES: TradeSide[] = ['BUY', 'SELL']

export const TRADE_COLUMNS: Record<TradeSortKey, string> = {
  trade_date: 'Date',
  ticker: 'Ticker',
  side: 'Side',
  quantity: 'Quantity',
  price: 'Price',
  gross: 'Trade value',
  fees: 'Fees',
}

export function hasTradeFilters(filters: TradeFilters): boolean {
  return Object.values(filters).some((value) => value !== '')
}

export function formatTradePrice(price: string, currency: string) {
  return formatCurrency(price, currency, 6)
}
