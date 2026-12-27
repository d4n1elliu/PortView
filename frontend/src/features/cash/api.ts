import { postJson, request } from '../../api/client'
import type { paths } from '../../api/generated/schema'
import { PAGE_SIZE } from '../../config'

type Cash = paths['/cash']
type Balances = paths['/cash/balances']['get']['responses'][200]['content']['application/json']
type TransferInput = Cash['post']['requestBody']['content']['application/json']
type Transfer = Cash['post']['responses'][201]['content']['application/json']
type VoidTransfer =
  paths['/cash/{transfer_id}/void']['post']['requestBody']['content']['application/json']

export type CashPage = Cash['get']['responses'][200]['content']['application/json']
export type CashBalance = Balances[number]
export type CashEntry = CashPage['items'][number]

export interface CashFilters {
  currency: string
  asOf: string
  transfersOnly: boolean
}

export function getCashBalances(signal: AbortSignal) {
  return request<Balances>('/cash/balances', { signal })
}

export function listCash(filters: CashFilters, offset: number, signal: AbortSignal) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
  if (filters.currency) params.set('currency', filters.currency)
  if (filters.asOf) params.set('as_of', filters.asOf)
  if (filters.transfersOnly) params.set('transfers_only', 'true')
  return request<CashPage>('/cash?' + params, { signal })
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
  return postJson<void>('/cash/' + id + '/void', { reason } satisfies VoidTransfer)
}
