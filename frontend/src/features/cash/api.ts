import { postForm, postJson, request } from '../../api/client'
import type { components, paths } from '../../api/generated/schema'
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
export type TransferPreview = components['schemas']['TransferPreview']
export type ImportedTransfer = components['schemas']['ImportedTransfer']
type Batch = components['schemas']['ImportBatchRead']
type Batches = paths['/cash/imports']['get']['responses'][200]['content']['application/json']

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

export function previewTransfers(file: File) {
  return postForm<TransferPreview>('/cash/import/preview', { file })
}

export function importTransfers(file: File, review: string) {
  return postForm<components['schemas']['ImportResult']>('/cash/import', { file, review })
}

export function listCashImports(limit: number, offset: number, signal: AbortSignal) {
  return request<Batches>('/cash/imports?limit=' + limit + '&offset=' + offset, { signal })
}

export function batchTransfers(id: number, signal: AbortSignal) {
  return request<ImportedTransfer[]>('/cash/imports/' + id + '/transfers', { signal })
}

export function rollbackCashImport(batch: Batch, reason: string) {
  return postJson<Batch>('/cash/imports/' + batch.id + '/rollback', {
    revision: batch.revision,
    reason,
  } satisfies components['schemas']['Change'])
}
