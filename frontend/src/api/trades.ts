import type { SortBy } from '../lib/sorting'
import type { TradeFilters } from '../lib/trades'
import { postForm, postJson, postNoContent, request, requestFile } from './client'
import type {
  EntryPreview,
  ImportBatch,
  LedgerEvent,
  ImportResult,
  Page,
  Trade,
  TradeFields,
  TradePage,
  TradePreview,
  TradeSortKey,
} from './types'

/** Columns of the trades CSV, in the order the backend documents them. */
export const TRADE_CSV_COLUMNS = ['trade_date', 'ticker', 'side', 'quantity', 'price', 'fees']

export interface TradeQuery {
  filters: TradeFilters
  sort: SortBy<TradeSortKey>
}

interface PageParams {
  limit: number
  offset: number
}

export function tradeQueryString(query: TradeQuery, page?: PageParams): string {
  const { filters, sort } = query
  const params = {
    ticker: filters.ticker,
    side: filters.side,
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
    sort: sort.key,
    order: sort.direction === 'ascending' ? 'asc' : 'desc',
    limit: page ? String(page.limit) : '',
    offset: page ? String(page.offset) : '',
  }
  const set = Object.entries(params).filter(([, value]) => value !== '')
  return new URLSearchParams(set).toString()
}

export function listTrades(
  query: TradeQuery,
  page: PageParams,
  signal?: AbortSignal,
): Promise<TradePage> {
  return request<TradePage>(`/trades?${tradeQueryString(query, page)}`, { signal })
}

export function exportTrades(query: TradeQuery): Promise<Blob> {
  return requestFile(`/trades/export?${tradeQueryString(query)}`)
}

export function previewTrade(input: TradeFields, signal: AbortSignal) {
  return postJson<EntryPreview>('/trades/preview', input, signal)
}

export function recordTrade(input: TradeFields, review: string, allowMatch: boolean) {
  return postJson<Trade>('/trades', { ...input, review, allow_match: allowMatch })
}

export function voidTrade(trade: Trade, reason: string) {
  return postNoContent('/trades/' + trade.id + '/void', { revision: trade.revision, reason })
}

export function previewTrades(file: File, keep: number[]) {
  return postForm<TradePreview>('/trades/import/preview', { file, keep: keep.join(',') })
}

export function importTrades(file: File, keep: number[], review: string) {
  return postForm<ImportResult>('/trades/import', { file, keep: keep.join(','), review })
}

export function listImports(
  limit: number,
  offset: number,
  signal?: AbortSignal,
): Promise<Page<ImportBatch>> {
  return request<Page<ImportBatch>>('/trades/imports?limit=' + limit + '&offset=' + offset, {
    signal,
  })
}

export function listEvents(offset: number, signal: AbortSignal) {
  return request<Page<LedgerEvent>>('/trades/events?limit=10&offset=' + offset, { signal })
}

export function batchTrades(id: number, signal: AbortSignal) {
  return request<Trade[]>('/trades/imports/' + id + '/trades', { signal })
}

export function rollbackBatch(batch: ImportBatch, reason: string) {
  return postJson<ImportBatch>('/trades/imports/' + batch.id + '/rollback', {
    revision: batch.revision,
    reason,
  })
}

export function correctTrade(trade: Trade, data: FormData) {
  return postJson<Trade>('/trades/' + trade.id + '/correct', {
    ...Object.fromEntries(data),
    revision: trade.revision,
    allow_match: data.has('allow_match'),
  })
}
