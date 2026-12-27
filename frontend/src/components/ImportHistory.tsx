import { useCallback, useState } from 'react'
import { batchTrades, listImports, rollbackBatch } from '../api/trades'
import type { ImportBatch } from '../api/types'
import { useApiQuery } from '../hooks/useApiQuery'
import { formatCount, formatDateTime } from '../lib/format'
import Alert from './ui/Alert'
import LoadState from './ui/LoadState'
import Pagination from './ui/Pagination'
import ImportBatchList from './ImportBatchList'
import ReviewDialog from './ReviewDialog'
import TradeTable from './TradeTable'

interface Props {
  canImport: boolean
  onRolledBack: () => void
}

function BatchReview({
  batch,
  canImport,
  onClose,
  onRolledBack,
}: Props & { batch: ImportBatch; onClose: () => void }) {
  const [offset, setOffset] = useState(0)
  const load = useCallback((signal: AbortSignal) => batchTrades(batch.id, signal), [batch.id])
  const { state, reload } = useApiQuery(load)
  const activeCount =
    state.status === 'loaded' ? state.data.filter((row) => !row.voided_at).length : 0
  const canRollback =
    canImport &&
    !batch.rolled_back_at &&
    state.status === 'loaded' &&
    state.data.length === batch.row_count
  return (
    <ReviewDialog
      title={'Review import #' + batch.id}
      onClose={onClose}
      action={canRollback ? 'Confirm rollback' : undefined}
      onSave={async (data) => {
        await rollbackBatch(batch, String(data.get('reason')))
        onRolledBack()
      }}
    >
      <p className="break-words">
        {batch.file_name} · {batch.imported_by} · {formatDateTime(batch.created_at)}
      </p>
      {batch.rolled_back_at && (
        <Alert variant="info">
          Rolled back {formatDateTime(batch.rolled_back_at)}. These trades no longer count towards
          your portfolio.
        </Alert>
      )}
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading trades…"
        isEmpty={(rows) => !rows.length}
        emptyText="No trades in this batch."
      >
        {(rows) => (
          <>
            <TradeTable trades={rows.slice(offset, offset + 10)} />
            <Pagination offset={offset} pageSize={10} total={rows.length} onChange={setOffset} />
          </>
        )}
      </LoadState>
      {canRollback && (
        <Alert variant="warning">
          {activeCount
            ? 'Rolling back this import removes ' +
              formatCount(activeCount, 'active trade', 'active trades') +
              ', including any corrections.'
            : 'All trades in this import were voided. Rolling back allows this file to be imported again.'}{' '}
          The batch and audit history will be retained.
        </Alert>
      )}
    </ReviewDialog>
  )
}

export default function ImportHistory(props: Props) {
  return (
    <ImportBatchList kind="Trade" loadBatches={listImports}>
      {(batch, close) => <BatchReview {...props} batch={batch} onClose={close} />}
    </ImportBatchList>
  )
}
