import { useCallback, useState } from 'react'
import { listEvents } from '../api/trades'
import { useApiQuery } from '../hooks/useApiQuery'
import { formatDateTime } from '../lib/format'
import Card from './ui/Card'
import LoadState from './ui/LoadState'
import Pagination from './ui/Pagination'

const LABELS: Record<string, string> = {
  add_security: 'Added security',
  edit_security: 'Edited security',
  archive_security: 'Archived security',
  restore_security: 'Restored security',
  allocation: 'Saved allocation targets',
  deposit: 'Recorded deposit',
  withdrawal: 'Recorded withdrawal',
  void_cash: 'Voided transfer',
  import_cash: 'Imported cash transfers',
  rollback_cash: 'Rolled back cash import',
  split: 'Recorded split',
  reverse_split: 'Reversed split',
  income: 'Recorded payment',
  void_income: 'Voided payment',
  import_income: 'Imported income payments',
  rollback_income: 'Rolled back income import',
  import: 'Imported batch',
  rollback: 'Rolled back batch',
  correction: 'Corrected trade',
  record_trade: 'Recorded trade',
  void_trade: 'Voided trade',
}

function Snapshot({
  label,
  values,
}: {
  label: string
  values: Record<string, string | number | null>
}) {
  return (
    <div className="rounded-md bg-slate-50 p-3">
      <h4 className="mb-2 font-medium">{label}</h4>
      <dl>
        {Object.entries(values).map(([key, value]) => (
          <div key={key} className="flex justify-between gap-3">
            <dt className="text-slate-500 capitalize">{key.replaceAll('_', ' ')}</dt>
            <dd className="min-w-0 text-right break-words tabular-nums">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export default function LedgerActivity() {
  const [offset, setOffset] = useState(0)
  const load = useCallback((signal: AbortSignal) => listEvents(offset, signal), [offset])
  const { state, reload } = useApiQuery(load)
  return (
    <Card title="Audit history">
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading history…"
        emptyText="No changes recorded yet."
        isEmpty={(data) => !data.total}
      >
        {(data) => (
          <>
            <div className="divide-y divide-slate-100">
              {data.items.map((e) => (
                <details key={e.id} className="py-3 text-sm">
                  <summary className="cursor-pointer font-medium">
                    {LABELS[e.action] ?? e.action} #{e.entity_id}
                    <span className="ml-2 font-normal text-slate-600">
                      {e.actor} · {formatDateTime(e.created_at)}
                    </span>
                  </summary>
                  {e.reason && <p className="my-2 break-words">{e.reason}</p>}
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {e.before && <Snapshot label="Before" values={e.before} />}
                    {e.after && <Snapshot label="After" values={e.after} />}
                  </div>
                </details>
              ))}
            </div>
            <Pagination
              offset={offset}
              total={data.total}
              pageSize={data.limit}
              onChange={setOffset}
            />
          </>
        )}
      </LoadState>
    </Card>
  )
}
