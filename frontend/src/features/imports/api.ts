import { postForm, postJson, request, requestFile } from '../../api/client'
import type { components, paths } from '../../api/generated/schema'

type Schemas = components['schemas']
export type Ledger = 'cash' | 'income'
type ExportFilters = NonNullable<
  paths['/cash/export' | '/income/export']['get']['parameters']['query']
>
export type Preview = Schemas['TransferPreview'] | Schemas['IncomePreview']
export type ImportedRow = Schemas['ImportedTransfer'] | Schemas['PaymentRead']
type Batch = Schemas['ImportBatchRead']
type Batches = paths[
  '/cash/imports' | '/income/imports']['get']['responses'][200]['content']['application/json']

export function exportLedger(ledger: Ledger, filters: ExportFilters) {
  const params = new URLSearchParams()
  if (filters.date_from) params.set('date_from', filters.date_from)
  if (filters.date_to) params.set('date_to', filters.date_to)
  if (filters.currency) params.set('currency', filters.currency)
  if (ledger === 'income') {
    if ('ticker' in filters && filters.ticker) params.set('ticker', filters.ticker)
    if ('kind' in filters && filters.kind) params.set('kind', filters.kind)
  }
  return requestFile('/' + ledger + '/export' + (params.size ? '?' + params : ''))
}

export function previewFile(ledger: Ledger, file: File) {
  return postForm<Preview>('/' + ledger + '/import/preview', { file })
}

export function confirmFile(ledger: Ledger, file: File, review: string) {
  return postForm<Schemas['ImportResult']>('/' + ledger + '/import', { file, review })
}

export function listBatches(ledger: Ledger, limit: number, offset: number, signal: AbortSignal) {
  return request<Batches>('/' + ledger + '/imports?limit=' + limit + '&offset=' + offset, {
    signal,
  })
}

export function batchRows(ledger: Ledger, id: number, signal: AbortSignal) {
  const resource = ledger === 'cash' ? 'transfers' : 'payments'
  return request<ImportedRow[]>('/' + ledger + '/imports/' + id + '/' + resource, { signal })
}

export function rollbackBatch(ledger: Ledger, batch: Batch, reason: string) {
  return postJson<Batch>('/' + ledger + '/imports/' + batch.id + '/rollback', {
    revision: batch.revision,
    reason,
  } satisfies Schemas['Change'])
}
