import { useCallback } from 'react'

import type { ImportBatch } from '../../api/types'
import ImportBatchList from '../../components/ImportBatchList'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import LoadState from '../../components/ui/LoadState'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatCount, formatDateTime } from '../../lib/format'
import { batchRows, listBatches, rollbackBatch, type Ledger } from './api'
import { ledgerLabels } from './labels'
import ImportRows from './ImportRows'

interface Props {
  ledger: Ledger
  editable: boolean
  onRolledBack: (message: string) => void
}

function BatchReview({
  ledger,
  batch,
  editable,
  onClose,
  onRolledBack,
}: Props & { batch: ImportBatch; onClose: () => void }) {
  const { name, unit, list, effect } = ledgerLabels[ledger]
  const load = useCallback(
    (signal: AbortSignal) => batchRows(ledger, batch.id, signal),
    [ledger, batch.id],
  )
  const { state, reload } = useApiQuery(load)
  const rows = state.status === 'loaded' ? state.data : undefined
  const active = rows?.filter((row) => !row.voided_at).length ?? 0
  const canRollback = editable && !batch.rolled_back_at && rows?.length === batch.row_count
  return (
    <ReviewDialog
      title={name + ' import #' + batch.id}
      fixedActions
      action={canRollback ? 'Confirm rollback' : undefined}
      onClose={onClose}
      onSave={async (data) => {
        await rollbackBatch(ledger, batch, String(data.get('reason')))
        onRolledBack('Rolled back ' + ledger + ' import #' + batch.id + '.')
      }}
    >
      <p className="wrap-anywhere">
        {batch.file_name} · {batch.imported_by} · {formatDateTime(batch.created_at)}
      </p>
      {batch.rolled_back_at && (
        <Alert variant="info">Rolled back {formatDateTime(batch.rolled_back_at)}.</Alert>
      )}
      <LoadState
        state={state}
        onRetry={reload}
        loadingText={'Loading ' + unit + 's…'}
        emptyText={'No ' + unit + 's found for this import.'}
        isEmpty={(entries) => entries.length === 0}
      >
        {(entries) => (
          <ImportRows label={list} rows={entries} rolledBackAt={batch.rolled_back_at} />
        )}
      </LoadState>
      {canRollback && (
        <Alert variant="warning">
          {active
            ? 'Rolling back removes ' +
              formatCount(active, 'active ' + unit, 'active ' + unit + 's') +
              ' from ' +
              effect +
              '. The original rows and audit history are retained.'
            : 'All ' + unit + 's were voided. Roll back to allow this file to be imported again.'}
        </Alert>
      )}
    </ReviewDialog>
  )
}

export default function LedgerHistory(props: Props) {
  const { ledger } = props
  const load = useCallback(
    (limit: number, offset: number, signal: AbortSignal) =>
      listBatches(ledger, limit, offset, signal),
    [ledger],
  )
  return (
    <ImportBatchList kind={ledgerLabels[ledger].name} loadBatches={load}>
      {(batch, close) => <BatchReview {...props} batch={batch} onClose={close} />}
    </ImportBatchList>
  )
}
