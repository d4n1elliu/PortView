import type { TradeQuery } from '../../api/trades'
import { formatCount, formatDate } from '../../lib/format'
import { NEWEST_FIRST } from '../../lib/trades'
import type { HoldingSort, HoldingsView, TradesView, ViewSettings } from './api'

export const PAGE_LABELS = { holdings: 'Holdings', trades: 'Trades' }

const columns: Record<HoldingSort | TradesView['sort'], string> = {
  ticker: 'Ticker',
  sector: 'Sector',
  quantity: 'Quantity',
  average_cost: 'Avg cost',
  last_price: 'Last price',
  day_change: 'Day change',
  cost_basis: 'Cost basis',
  market_value: 'Market value',
  unrealised_pnl: 'Unrealised P&L',
  weight: 'Weight',
  realised_pnl: 'Realised P&L',
  trade_date: 'Date',
  side: 'Side',
  price: 'Price',
  gross: 'Trade value',
  fees: 'Fees',
}

export function holdingsView(settings?: ViewSettings): HoldingsView {
  return {
    page: 'holdings',
    search: '',
    sector: '',
    asset_class: '',
    show_closed: false,
    as_of: null,
    sort: null,
    direction: 'ascending',
    hidden_columns: [],
    ...(settings?.page === 'holdings' ? settings : {}),
  }
}

export function tradeQuery(settings?: ViewSettings): TradeQuery {
  const trades = settings?.page === 'trades' ? settings : undefined
  return {
    filters: {
      ticker: trades?.ticker ?? '',
      side: trades?.side ?? '',
      dateFrom: trades?.date_from ?? '',
      dateTo: trades?.date_to ?? '',
    },
    sort: {
      key: trades?.sort ?? NEWEST_FIRST.key,
      direction: trades?.direction ?? NEWEST_FIRST.direction,
    },
  }
}

export function tradesView({ filters, sort }: TradeQuery): TradesView {
  return {
    page: 'trades',
    ticker: filters.ticker,
    side: filters.side || null,
    date_from: filters.dateFrom || null,
    date_to: filters.dateTo || null,
    sort: sort.key,
    direction: sort.direction,
  }
}

function withDefaults(settings: ViewSettings) {
  return settings.page === 'holdings' ? holdingsView(settings) : tradesView(tradeQuery(settings))
}

export function isModified(current: ViewSettings, original: ViewSettings) {
  const saved: Record<string, unknown> = withDefaults(original)
  return Object.entries(withDefaults(current)).some(([field, value]) => {
    const previous = saved[field]
    if (Array.isArray(value) && Array.isArray(previous)) {
      return value.length !== previous.length || value.some((column) => !previous.includes(column))
    }
    return value !== previous
  })
}

export function filterProblem(settings: ViewSettings) {
  if (settings.page === 'holdings') {
    if (settings.search && Array.from(settings.search).length > 200)
      return 'Shorten the ticker or name search to 200 characters before saving.'
  } else if (settings.date_from && settings.date_to && settings.date_from > settings.date_to) {
    return 'Choose a start date on or before the end date before saving.'
  }
}

export function describeView(view: ViewSettings): string {
  const settings = withDefaults(view)
  const details =
    settings.page === 'holdings'
      ? [
          settings.search && '“' + settings.search + '”',
          settings.sector,
          settings.asset_class,
          settings.show_closed ? 'Open and closed' : 'Open positions',
          settings.as_of ? 'As at ' + formatDate(settings.as_of) : 'Latest',
        ]
      : [
          settings.ticker || 'All tickers',
          settings.side || 'Buys and sells',
          settings.date_from && 'From ' + formatDate(settings.date_from),
          settings.date_to && 'To ' + formatDate(settings.date_to),
        ]
  if (settings.sort) details.push(columns[settings.sort] + ' ' + settings.direction)
  if (settings.page === 'holdings' && settings.hidden_columns.length) {
    details.push(formatCount(settings.hidden_columns.length, 'hidden column', 'hidden columns'))
  }
  return details.filter(Boolean).join(' · ')
}
