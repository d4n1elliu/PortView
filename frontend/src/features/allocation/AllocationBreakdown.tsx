import { useState } from 'react'

import type { AllocationReport } from '../../api/allocation'
import Button from '../../components/ui/Button'
import DataTable, { type Column } from '../../components/ui/DataTable'
import SearchInput from '../../components/ui/SearchInput'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { sortRows } from '../../hooks/useSortedRows'
import { LAYOUTS, useTableLayout } from '../../hooks/useTableLayout'
import { formatCount, formatQuantity } from '../../lib/format'
import { nextSort, type SortBy } from '../../lib/sorting'
import { MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import { positionColumns } from './columns'
import { percent, type Position } from './weights'

interface Props {
  report: AllocationReport
  positions: Position[]
  active: boolean
}

function positionKey(row: Position) {
  return row.ticker ?? '$cash'
}

function Cards({ rows, columns }: { rows: Position[]; columns: Column<Position>[] }) {
  const [name, value, bar, ...metrics] = columns
  return (
    <ul
      aria-label="Portfolio weights"
      className="grid gap-3 border-t border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2 sm:px-6 sm:py-4 lg:grid-cols-3"
    >
      {rows.map((row) => (
        <li
          key={positionKey(row)}
          className="flex min-w-0 flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm tabular-nums wrap-anywhere shadow-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 text-base">{name.render(row)}</div>
            <div className="max-w-1/2 text-right">
              <span className="sr-only">Value </span>
              {value.render(row)}
            </div>
          </div>
          {bar.render(row)}
          <dl className="mt-auto grid grid-cols-2 gap-x-2 gap-y-3">
            {metrics.map((metric) => (
              <div key={metric.header} className="even:text-right">
                <dt className="mb-0.5 text-xs text-slate-600">{metric.header}</dt>
                <dd>{metric.render(row)}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  )
}

interface Filter {
  label: string
  matches: (row: Position) => boolean
}

function positionFilters(rows: Position[]) {
  const filters: Filter[] = [{ label: 'All', matches: () => true }]
  if (rows.some((row) => row.drift_pp !== null)) {
    filters.push(
      { label: 'Drift alerts', matches: (row) => row.outside_limit },
      { label: 'Overweight', matches: (row) => Number(row.drift_pp) > 0 },
      { label: 'Underweight', matches: (row) => Number(row.drift_pp) < 0 },
    )
  }
  if (rows.some((row) => row.ticker && row.weight_pct !== null)) {
    filters.push({ label: 'Concentration', matches: (row) => row.concentrated })
  }
  const needsPrice = (row: Position) =>
    row.price_status === 'stale' || row.price_status === 'missing'
  if (rows.some(needsPrice)) filters.push({ label: 'Price issues', matches: needsPrice })
  return filters.map((filter) => ({ ...filter, count: rows.filter(filter.matches).length }))
}

const defaultSort: SortBy<string> = { key: 'weight', direction: 'descending' }

export default function AllocationBreakdown({ report, positions, active }: Props) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [order, setOrder] = useState(defaultSort)
  const [layout, setLayout] = useTableLayout()
  if (!active) return null

  const { plan, simulation } = report
  const targets = positions.some((row) => row.target_pct !== null)
  const columns = positionColumns(plan.currency, targets, !!simulation)
  const sortable = columns.filter((column) => column.sortKey)
  const sort = sortable.some((column) => column.sortKey === order.key) ? order : defaultSort
  const filters = positionFilters(positions)
  const selected = filters.find((item) => item.label === filter) ?? filters[0]
  const query = search.trim().toLowerCase()
  const visible = positions.filter(
    (row) =>
      selected.matches(row) &&
      [row.ticker ?? 'Cash', row.sector ?? ''].some((text) => text.toLowerCase().includes(query)),
  )
  const rows = sortRows(visible, columns, sort)
  const ascending = sort.direction === 'ascending'
  const cards = layout === 'Cards'

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-6 sm:py-4">
        <div className="mr-auto flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold sm:text-lg">Portfolio weights</h2>
          <span
            aria-live="polite"
            aria-atomic="true"
            className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-600 max-[24rem]:sr-only"
          >
            {rows.length === positions.length
              ? rows.length
              : rows.length + ' of ' + positions.length}
            <span className="sr-only"> positions shown</span>
          </span>
        </div>
        <div className="min-w-0 max-md:order-last max-md:w-full max-md:[&_input]:w-full">
          <SearchInput
            label="Search positions"
            placeholder="Ticker or sector"
            value={search}
            onChange={setSearch}
          />
        </div>
        <ViewSwitch
          label="Allocation layout"
          options={LAYOUTS}
          value={layout}
          onChange={setLayout}
        />
      </div>
      {(filters.length > 1 || simulation) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3 text-sm sm:px-6 sm:pb-4">
          <select
            aria-label="Position filter"
            className={TEXT_INPUT + ' min-w-48! max-w-52 flex-1 sm:hidden'}
            value={selected.label}
            onChange={(event) => setFilter(event.target.value)}
          >
            {filters.map((item) => (
              <option key={item.label} value={item.label}>
                {item.label === 'All' ? 'All positions' : item.label} ({item.count})
              </option>
            ))}
          </select>
          <div
            role="group"
            aria-label="Filter positions"
            className="hidden flex-wrap gap-1.5 sm:flex"
          >
            {filters.map((item) => (
              <button
                type="button"
                key={item.label}
                aria-pressed={selected === item}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 aria-pressed:border-blue-200 aria-pressed:bg-blue-50 aria-pressed:text-blue-800"
                onClick={() => setFilter(selected === item ? 'All' : item.label)}
              >
                {item.label} <span className="font-semibold tabular-nums">{item.count}</span>
              </button>
            ))}
          </div>
          {simulation && (
            <a href="#rebalance" className={TEXT_LINK + ' py-1 text-xs max-sm:py-3'}>
              {simulation.trades.length ? (
                <>
                  <span className="max-[24rem]:sr-only">Review </span>
                  {formatCount(simulation.trades.length, 'trade', 'trades')}
                </>
              ) : (
                <>
                  View cash<span className="max-[24rem]:sr-only"> projection</span>
                </>
              )}
            </a>
          )}
        </div>
      )}
      {!rows.length ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-4 py-5 sm:px-6">
          <p className={MUTED_TEXT}>No positions match these filters.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setFilter('All')
              setSearch('')
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : cards ? (
        <>
          <div className="flex items-center gap-2 px-3 pb-3 text-sm sm:px-6">
            <label className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
              <span className="shrink-0 text-slate-600">Sort by</span>
              <select
                className={TEXT_INPUT + ' sm:w-auto'}
                value={sort.key}
                onChange={(e) => setOrder({ key: e.target.value, direction: sort.direction })}
              >
                {sortable.map((column) => (
                  <option key={column.sortKey} value={column.sortKey}>
                    {column.header}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="secondary"
              className="size-11 shrink-0 p-0 text-lg sm:size-10"
              aria-label={ascending ? 'Sort descending' : 'Sort ascending'}
              onClick={() => setOrder(nextSort(sort, sort.key))}
            >
              <span aria-hidden="true">{ascending ? '↑' : '↓'}</span>
            </Button>
          </div>
          <Cards rows={rows} columns={columns} />
        </>
      ) : (
        <DataTable
          label="Portfolio weights"
          compactHeaders
          columns={columns}
          rows={rows}
          getRowKey={positionKey}
          sort={sort}
          onSort={(key) => setOrder(nextSort(sort, key))}
        />
      )}
      <div className="space-y-1 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-6">
        <p>
          Bars show current weights including cash.
          {targets && ' Markers show targets. Drift is the difference in percentage points (pp).'}
          {simulation && ' Projected weights use the simulated trades.'}
        </p>
        <p>
          {targets && 'Drift alerts start at ±' + formatQuantity(plan.drift_limit_pp) + ' pp. '}
          Securities above {percent(plan.concentration_limit_pct)} are flagged as concentrated.
        </p>
      </div>
    </section>
  )
}
