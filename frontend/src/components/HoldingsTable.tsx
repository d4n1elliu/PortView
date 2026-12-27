import type { Holding } from '../api/types'
import { HOLDING_COLUMNS, type HoldingColumn } from '../features/holdings/columns'
import type { HoldingSort } from '../features/savedViews/api'
import { sortRows } from '../hooks/useSortedRows'
import type { SortBy } from '../lib/sorting'
import DataTable from './ui/DataTable'

interface Props {
  holdings: Holding[]
  columns?: HoldingColumn[]
  sort: SortBy<HoldingSort> | null
  onSort: (key: HoldingSort) => void
}

function HoldingsTable({ holdings, columns = HOLDING_COLUMNS, sort, onSort }: Props) {
  return (
    <DataTable
      label="Portfolio positions"
      compactHeaders
      columns={columns}
      rows={sortRows(holdings, columns, sort)}
      sort={sort}
      onSort={(key) => onSort(key as HoldingSort)}
      getRowKey={(holding) => holding.ticker}
    />
  )
}

export default HoldingsTable
