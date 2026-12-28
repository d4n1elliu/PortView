import { useState, type ReactNode } from 'react'

import { formatRange } from '../../lib/format'
import DataTable, { type Column } from './DataTable'
import Pagination from './Pagination'

const PAGE_SIZE = 10

interface Props {
  label: string
  count: number
  columns: Column<number>[]
  renderItem?: (index: number) => ReactNode
  initialIndex?: number
  newestFirst?: boolean
}

export default function ChartFigures({
  label,
  count,
  columns,
  renderItem,
  initialIndex = -1,
  newestFirst,
}: Props) {
  const restore = initialIndex >= 0 && initialIndex < count
  const [open, setOpen] = useState(restore)
  const [offset, setOffset] = useState(() => {
    if (!restore) return 0
    const position = newestFirst ? count - 1 - initialIndex : initialIndex
    return Math.floor(position / PAGE_SIZE) * PAGE_SIZE
  })
  if (!count) return null

  const start = offset < count ? offset : 0
  const rows = Array.from({ length: Math.min(PAGE_SIZE, count - start) }, (_, i) =>
    newestFirst ? count - 1 - start - i : start + i,
  )

  return (
    <details
      open={open}
      className="mt-3 border-t border-slate-200 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer py-3 font-medium">
        View chart data<span className="sr-only"> for {label}</span>
      </summary>
      {open && (
        <>
          {count > PAGE_SIZE && (
            <p role="status" className="pb-2 text-xs text-slate-600">
              {formatRange(start, rows.length, count)}
            </p>
          )}
          {renderItem ? (
            <ul aria-label={label} className="divide-y divide-slate-200 border-t border-slate-200">
              {rows.map((index) => (
                <li key={index}>{renderItem(index)}</li>
              ))}
            </ul>
          ) : (
            <DataTable label={label} rows={rows} columns={columns} getRowKey={(index) => index} />
          )}
          <Pagination offset={start} total={count} pageSize={PAGE_SIZE} onChange={setOffset} />
        </>
      )}
    </details>
  )
}
