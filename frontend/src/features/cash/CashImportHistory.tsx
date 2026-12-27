import { useCallback } from 'react'

import type { ImportBatch } from '../../api/types'
import ImportBatchList from '../../components/ImportBatchList'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import LoadState from '../../components/ui/LoadState'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatCount, formatDateTime } from '../../lib/format'
import { batchTransfers, listCashImports, rollbackCashImport } from './api'
import TransferRows from './TransferRows'

interface Props {
  editable: boolean
  onRolledBack: (message: string) => void
}

function BatchReview({
  batch,
  editable,
  onClose,
  onRolledBack,
}: Props & { batch: ImportBatch; onClose: () => void }) {
  const load = useCallback((signal: AbortSignal) => batchTransfers(batch.id, signal), [batch.id])
  const { state, reload } = useApiQuery(load)
  const rows = state.status === 'loaded' ? state.data : undefined
  const active = rows?.filter((row) => !row.voided_at).length ?? 0
  const canRollback = editable && !batch.rolled_back_at && rows?.length === batch.row_count
  return (
    <ReviewDialog
      title={'Cash import #' + batch.id}
      fixedActions
      action={canRollback ? 'Confirm rollback' : undefined}
      onClose={onClose}
      onSave={async (data) => {
        await rollbackCashImport(batch, String(data.get('reason')))
        onRolledBack('Rolled back cash import #' + batch.id + '.')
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
        loadingText="Loading transfers…"
        emptyText="No transfers found for this import."
        isEmpty={(entries) => entries.length === 0}
      >
        {(entries) => <TransferRows rows={entries} rolledBackAt={batch.rolled_back_at} />}
      </LoadState>
      {canRollback && (
        <Alert variant="warning">
          {active
            ? 'Rolling back removes ' +
              formatCount(active, 'active transfer', 'active transfers') +
              ' from cash balances. The original rows and audit history are retained.'
            : 'All transfers were voided. Roll back to allow this file to be imported again.'}
        </Alert>
      )}
    </ReviewDialog>
  )
}

export default function CashImportHistory(props: Props) {
  return (
    <ImportBatchList kind="Cash" loadBatches={listCashImports}>
      {(batch, close) => <BatchReview {...props} batch={batch} onClose={close} />}
    </ImportBatchList>
  )
}
