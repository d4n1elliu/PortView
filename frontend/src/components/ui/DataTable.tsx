import type { ReactNode } from 'react'

import { useSortedRows } from '../../hooks/useSortedRows'
import type { SortValue } from '../../hooks/useSortedRows'
import type { SortBy, SortDirection } from '../../lib/sorting'
import ActionIcon from './ActionIcon'
import ScrollableTable from './ScrollableTable'

export interface Column<T> {
  header: string
  render: (row: T) => ReactNode
  align?: 'left' | 'right'
  className?: string
  /** Use sortValue for local sorting and sortKey for externally sorted rows. */
  sortValue?: (row: T) => SortValue
  sortKey?: string
}

interface DataTableProps<T> {
  label: string
  columns: Column<T>[]
  rows: T[]
  getRowKey: (row: T) => string | number
  sort?: SortBy<string> | null
  onSort?: (sortKey: string) => void
  compactHeaders?: boolean
}

const CELL_SPACING =
  'px-2 py-3 first:pl-4 last:pr-4 sm:first:sticky sm:first:left-0 sm:first:pl-6 sm:last:pr-6'

const NUMBER_CELL = 'text-right tabular-nums whitespace-nowrap'

function DataTable<T>({
  label,
  columns,
  rows,
  getRowKey,
  sort,
  onSort,
  compactHeaders,
}: DataTableProps<T>) {
  const headingStyle = compactHeaders
    ? 'bg-slate-50 font-semibold'
    : 'bg-white font-medium uppercase tracking-wide'
  const local = useSortedRows(rows, columns)
  const sortedOutside = sort !== undefined && onSort !== undefined
  const shownRows = sortedOutside ? rows : local.sortedRows

  function sortIdOf(column: Column<T>): string | undefined {
    if (sortedOutside) return column.sortKey
    return column.sortValue ? (column.sortKey ?? column.header) : undefined
  }

  function directionOf(sortId: string): SortDirection | undefined {
    if (!sortedOutside) return local.directionOf(sortId)
    return sort?.key === sortId ? sort.direction : undefined
  }

  return (
    <ScrollableTable label={label} className="w-full text-left text-sm">
      <thead className="border-y border-slate-200 text-xs text-slate-600">
        <tr>
          {columns.map((column) => {
            const alignRight = column.align === 'right'
            const sortId = sortIdOf(column)
            const direction = sortId === undefined ? undefined : directionOf(sortId)
            return (
              <th
                key={column.header}
                scope="col"
                aria-sort={direction}
                className={`${CELL_SPACING} whitespace-nowrap ${headingStyle} ${alignRight ? 'text-right' : ''}`}
              >
                {sortId !== undefined ? (
                  <SortButton
                    label={column.header}
                    direction={direction}
                    alignRight={alignRight}
                    onClick={() => (sortedOutside ? onSort(sortId) : local.toggleSort(sortId))}
                  />
                ) : (
                  column.header
                )}
              </th>
            )
          })}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {shownRows.map((row) => (
          <tr key={getRowKey(row)}>
            {columns.map((column) => (
              <td
                key={column.header}
                className={`${CELL_SPACING} sm:first:bg-white ${column.align === 'right' ? NUMBER_CELL : ''} ${column.className ?? ''}`}
              >
                {column.render(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </ScrollableTable>
  )
}

interface SortButtonProps {
  label: string
  direction: SortDirection | undefined
  alignRight: boolean
  onClick: () => void
}

function SortButton({ label, direction, alignRight, onClick }: SortButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      // Arrow first when right-aligned, so the heading lines up with its numbers.
      className={`-my-2 inline-flex min-h-8 items-center gap-1 [text-transform:inherit] hover:text-slate-900 max-sm:min-h-11 ${alignRight ? 'flex-row-reverse' : ''}`}
    >
      {label}
      <ActionIcon
        name={direction === 'descending' ? 'down' : 'up'}
        className={direction ? '' : 'invisible'}
      />
    </button>
  )
}

export default DataTable
