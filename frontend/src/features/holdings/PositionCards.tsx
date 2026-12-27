import type { Holding } from '../../api/types'
import Button from '../../components/ui/Button'
import { sortRows } from '../../hooks/useSortedRows'
import type { SortBy, SortDirection } from '../../lib/sorting'
import { FOCUS_OUTLINE, TEXT_INPUT } from '../../lib/styles'
import type { HoldingSort } from '../savedViews/api'
import type { HoldingColumn } from './columns'

interface Props {
  holdings: Holding[]
  columns: HoldingColumn[]
  sort: SortBy<HoldingSort> | null
  onSort: (key: HoldingSort, direction?: SortDirection) => void
}

function Metrics({ columns, holding }: { columns: HoldingColumn[]; holding: Holding }) {
  if (!columns.length) return null
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-sm tabular-nums wrap-anywhere">
      {columns.map((column) => (
        <div key={column.sortKey} className="min-w-0 even:text-right">
          <dt className="mb-1 text-xs text-slate-600">{column.header}</dt>
          <dd className="font-medium">{column.render(holding)}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function PositionCards({ holdings, columns, sort, onSort }: Props) {
  const key = sort?.key ?? 'ticker'
  const ascending = sort?.direction !== 'descending'
  const security = columns[0]
  const change = columns.find((column) => column.sortKey === 'day_change')
  const details = columns.filter((column) => column !== security && column !== change)
  return (
    <div className="space-y-3 border-t border-slate-200 bg-slate-50/60 p-3 sm:px-6 sm:py-4">
      <div className="flex items-center gap-2 text-sm">
        <label className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
          <span className="shrink-0 text-slate-600">Sort by</span>
          <select
            className={TEXT_INPUT + ' sm:w-auto ' + FOCUS_OUTLINE}
            value={key}
            onChange={(event) => onSort(event.target.value as HoldingSort)}
          >
            {columns.map((column) => (
              <option value={column.sortKey} key={column.sortKey}>
                {column.header}
              </option>
            ))}
          </select>
        </label>
        <Button
          variant="secondary"
          aria-label={ascending ? 'Sort descending' : 'Sort ascending'}
          title={ascending ? 'Sort descending' : 'Sort ascending'}
          className="size-11 shrink-0 p-0 text-lg sm:size-10"
          onClick={() => onSort(key, ascending ? 'descending' : 'ascending')}
        >
          <span aria-hidden="true">{ascending ? '↑' : '↓'}</span>
        </Button>
      </div>
      <ul
        aria-label="Portfolio positions"
        className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {sortRows(holdings, columns, sort).map((holding) => {
          const primary =
            Number(holding.quantity) === 0
              ? ['realised_pnl', 'quantity', 'sector']
              : ['market_value', 'unrealised_pnl', 'last_price', 'weight']
          const main = details.filter(
            (column) =>
              details.length <= 4 || primary.includes(column.sortKey) || column.sortKey === key,
          )
          const more = details.filter((column) => !main.includes(column))
          return (
            <li
              key={holding.ticker}
              className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex flex-wrap justify-between gap-x-2 gap-y-1">
                <div className="min-w-0 flex-1 text-base">{security.render(holding)}</div>
                {change && (
                  <div className="text-right">
                    <div className="mb-1 text-xs text-slate-600">{change.header}</div>
                    {change.render(holding)}
                  </div>
                )}
              </div>
              <Metrics columns={main} holding={holding} />
              {more.length > 0 && (
                <details className="group border-t border-slate-100">
                  <summary className="cursor-pointer py-3 -mb-2 text-sm font-medium text-slate-700 group-open:mb-0">
                    Position details<span className="sr-only"> for {holding.ticker}</span>
                  </summary>
                  <Metrics columns={more} holding={holding} />
                </details>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
