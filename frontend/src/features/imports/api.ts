import { postForm, postJson, request } from '../../api/client'
import type { components, paths } from '../../api/generated/schema'

type Schemas = components['schemas']
export type Ledger = 'cash' | 'income'
export type Preview = Schemas['TransferPreview'] | Schemas['IncomePreview']
export type ImportedRow = Schemas['ImportedTransfer'] | Schemas['PaymentRead']
type Batch = Schemas['ImportBatchRead']
type Batches = paths[
  '/cash/imports' | '/income/imports']['get']['responses'][200]['content']['application/json']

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
