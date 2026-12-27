import { useRef, useState } from 'react'

import Badge from '../../components/ui/Badge'
import Pagination from '../../components/ui/Pagination'
import { formatCurrency, formatDate, formatRange } from '../../lib/format'
import type { ImportedRow, Preview } from './api'

type Row = Preview['rows'][number] | ImportedRow
const PAGE_SIZE = 8

function status(row: Row, rolledBackAt?: string | null) {
  if ('row_number' in row) {
    if (row.saved_id) return <Badge tone="warning">Saved #{row.saved_id}</Badge>
    if (row.repeats_row) return <Badge tone="warning">Same as row {row.repeats_row}</Badge>
    return <Badge tone="positive">New</Badge>
  }
  if (!row.voided_at) return <Badge tone="positive">Active</Badge>
  return <Badge tone="neutral">{row.voided_at === rolledBackAt ? 'Rolled back' : 'Voided'}</Badge>
}

export default function ImportRows({
  label,
  rows,
  rolledBackAt,
}: {
  label: string
  rows: Row[]
  rolledBackAt?: string | null
}) {
  const [offset, setOffset] = useState(0)
  const list = useRef<HTMLUListElement>(null)
  const shown = rows.slice(offset, offset + PAGE_SIZE)
  return (
    <div className="rounded-lg border border-slate-200">
      <ul ref={list} tabIndex={-1} aria-label={label} className="divide-y divide-slate-200">
        {shown.map((row) => {
          const entry = 'transfer' in row ? row.transfer : 'payment' in row ? row.payment : row
          const day = 'paid_on' in entry ? entry.paid_on : entry.effective_date
          const number = 'row_number' in row ? row.row_number : row.import_row
          return (
            <li
              key={number}
              className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-x-2 gap-y-1 p-3 wrap-anywhere sm:grid-cols-[4.5rem_1fr_minmax(7rem,auto)_9rem]"
            >
              <span className="text-xs text-slate-600">Row {number}</span>
              <div className="max-sm:col-start-1 max-sm:row-start-2">
                <p className="font-medium">
                  {'ticker' in entry && <span className="font-semibold">{entry.ticker} </span>}
                  <span className="capitalize">{entry.kind}</span>
                </p>
                <p className="text-xs text-slate-600">{formatDate(day)}</p>
              </div>
              <p className="text-right font-medium tabular-nums max-sm:col-start-2 max-sm:row-start-2">
                <span className="text-xs text-slate-600">{entry.currency} </span>
                {formatCurrency(entry.amount, entry.currency)}
              </p>
              <div className="text-right max-sm:col-start-2 max-sm:row-start-1">
                {status(row, rolledBackAt)}
              </div>
              {'reference' in entry && entry.reference && (
                <p className="col-span-full text-slate-600 sm:col-start-2">{entry.reference}</p>
              )}
            </li>
          )
        })}
      </ul>
      {rows.length > PAGE_SIZE && (
        <p role="status" className="p-3 text-xs text-slate-600">
          Showing {formatRange(offset, shown.length, rows.length)}
        </p>
      )}
      <Pagination
        offset={offset}
        pageSize={PAGE_SIZE}
        total={rows.length}
        onChange={(next) => {
          setOffset(next)
          list.current?.focus()
        }}
      />
    </div>
  )
}
