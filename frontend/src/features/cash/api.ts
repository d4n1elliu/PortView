import { postJson, postNoContent, request, requestRows } from '../../api/client'
import type { paths } from '../../api/generated/schema'
import { PAGE_SIZE } from '../../config'
import type { SortBy } from '../../lib/sorting'

type Cash = paths['/cash']
type Balances = paths['/cash/balances']['get']['responses'][200]['content']['application/json']
type TransferInput = Cash['post']['requestBody']['content']['application/json']
type Transfer = Cash['post']['responses'][201]['content']['application/json']
type VoidTransfer =
  paths['/cash/{transfer_id}/void']['post']['requestBody']['content']['application/json']

export type CashPage = Cash['get']['responses'][200]['content']['application/json']
export type CashBalance = Balances[number]
export type CashEntry = CashPage['items'][number]
export type CashHistory =
  paths['/cash/history']['get']['responses'][200]['content']['application/json']
export type CashSort = NonNullable<NonNullable<Cash['get']['parameters']['query']>['sort']>
export type TransferKind = TransferInput['kind']

export interface CashFilters {
  currency: string
  asOf: string
  dateFrom: string
  kind: CashEntry['kind'] | 'transfers' | ''
}

export function getCashBalances(signal: AbortSignal) {
  return requestRows<CashBalance>('/cash/balances', { signal })
}

function applyWindow(params: URLSearchParams, filters: CashFilters) {
  if (filters.currency) params.set('currency', filters.currency)
  if (filters.asOf) params.set('as_of', filters.asOf)
  if (filters.dateFrom) params.set('date_from', filters.dateFrom)
}

export function listCash(
  filters: CashFilters,
  sort: SortBy<CashSort>,
  offset: number,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
  applyWindow(params, filters)
  if (filters.kind === 'transfers') params.set('transfers_only', 'true')
  else if (filters.kind) params.set('kind', filters.kind)
  params.set('sort', sort.key)
  params.set('order', sort.direction === 'ascending' ? 'asc' : 'desc')
  return request<CashPage>('/cash?' + params, { signal })
}

export function getCashHistory(filters: CashFilters, signal: AbortSignal) {
  const params = new URLSearchParams()
  applyWindow(params, filters)
  return request<CashHistory>('/cash/history' + (params.size ? '?' + params : ''), { signal })
}

export function recordTransfer(data: FormData) {
  const kind = data.get('kind')
  if (kind !== 'deposit' && kind !== 'withdrawal') throw new Error('Choose a transfer type.')
  const transfer: TransferInput = {
    kind,
    currency: String(data.get('currency') ?? ''),
    effective_date: String(data.get('effective_date') ?? ''),
    amount: String(data.get('amount') ?? ''),
    reference: String(data.get('reference') ?? ''),
  }
  return postJson<Transfer>('/cash', transfer)
}

export function voidTransfer(id: number, reason: string) {
  return postNoContent('/cash/' + id + '/void', { reason } satisfies VoidTransfer)
}
