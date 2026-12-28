import { useCallback, useState, type ReactNode } from 'react'
import type { ImportBatch, Page } from '../api/types'
import { IMPORT_HISTORY_SIZE } from '../config'
import { useApiQuery } from '../hooks/useApiQuery'
import { formatCount, formatDateTime } from '../lib/format'
import { ACTION_BUTTON } from '../lib/styles'
import Badge from './ui/Badge'
import Card from './ui/Card'
import LoadState from './ui/LoadState'
import Pagination from './ui/Pagination'

interface Props {
  kind: 'Trade' | 'Cash' | 'Income'
  loadBatches: (limit: number, offset: number, signal: AbortSignal) => Promise<Page<ImportBatch>>
  children: (batch: ImportBatch, close: () => void) => ReactNode
}

export default function ImportBatchList({ kind, loadBatches, children }: Props) {
  const unit = { Trade: 'trade', Cash: 'transfer', Income: 'payment' }[kind]
  const [batch, setBatch] = useState<ImportBatch>()
  const [offset, setOffset] = useState(0)
  const load = useCallback(
    (signal: AbortSignal) => loadBatches(IMPORT_HISTORY_SIZE, offset, signal),
    [loadBatches, offset],
  )
  const { state, reload } = useApiQuery(load)
  return (
    <Card title="Import history" aside={'Select a file to review its ' + unit + 's'}>
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading imports…"
        emptyText="No files have been imported yet."
        isEmpty={(data) => data.total === 0}
      >
        {(data) => (
          <>
            <ul
              aria-label={kind + ' imports'}
              className="divide-y divide-slate-200 border-t border-slate-200 text-sm"
            >
              {data.items.map((row) => (
                <li
                  key={row.id}
                  className="grid items-center gap-x-5 gap-y-1 py-3 wrap-anywhere sm:grid-cols-[1fr_1fr_auto]"
                >
                  <button
                    className={ACTION_BUTTON + ' justify-self-start'}
                    type="button"
                    onClick={() => setBatch(row)}
                  >
                    #{row.id} · {row.file_name}
                  </button>
                  <p className="text-slate-600">
                    {row.imported_by} · {formatDateTime(row.created_at)}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                    {formatCount(row.row_count, unit, unit + 's')}
                    {row.rolled_back_at ? (
                      <Badge tone="neutral">Rolled back</Badge>
                    ) : (
                      <Badge tone="positive">Active</Badge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <Pagination
              offset={offset}
              pageSize={data.limit}
              total={data.total}
              onChange={setOffset}
            />
          </>
        )}
      </LoadState>
      {batch && children(batch, () => setBatch(undefined))}
    </Card>
  )
}
