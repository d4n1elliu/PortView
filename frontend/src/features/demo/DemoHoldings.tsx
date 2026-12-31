import { useState } from 'react'

import Card from '../../components/ui/Card'
import ViewSwitch from '../../components/ui/ViewSwitch'
import {
  formatCurrency,
  formatPercent,
  formatProfit,
  formatQuantity,
  formatSignedPercent,
} from '../../lib/format'
import { holdings, total } from './portfolio'

const filters = ['All', 'Gainers', 'Losers'] as const
const columns =
  'grid grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-2 gap-y-1 @max-[13rem]/positions:grid-cols-[minmax(0,1fr)_1rem] @min-[23rem]/positions:grid-cols-[minmax(0,1fr)_6rem_6rem_1rem] @min-[29rem]/positions:grid-cols-[minmax(0,1fr)_3.75rem_6rem_6rem_1rem]'

const sectors = {
  Financials: ['bg-blue-50 text-blue-700', 'M3 9h18L12 3 3 9ZM6 12v6m6-6v6m6-6v6M3 21h18'],
  Energy: ['bg-indigo-50 text-indigo-700', 'm14 2-11 12h8l-1 8 11-12h-8Z'],
  Retail: ['bg-amber-50 text-amber-800', 'M5 8h14l1 13H4L5 8Zm4 2V6a3 3 0 1 1 6 0v4'],
  Technology: ['bg-cyan-50 text-cyan-800', 'M4 4h16v12H4zM8 20h8m-4-4v4'],
  Industrials: [
    'bg-slate-100 text-slate-700',
    'M2 16V5h12v11H8m6-8h4l4 5v3h-2M8 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  ],
}

function Position({ row }: { row: (typeof holdings)[number] }) {
  const weight = Number(row.market_value) / total
  const [colour, path] = sectors[row.sector]
  return (
    <details
      className="group scroll-my-4"
      onToggle={({ currentTarget }) => {
        if (currentTarget.open) currentTarget.scrollIntoView({ block: 'nearest' })
      }}
    >
      <summary
        className={
          columns + ' rounded-md py-3 text-sm hover:bg-slate-50 [&::-webkit-details-marker]:hidden'
        }
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <svg
            aria-hidden="true"
            className={
              'hidden size-8 shrink-0 rounded-lg p-1.5 @min-[19rem]/positions:block ' + colour
            }
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
          >
            <path d={path} />
          </svg>
          <span>
            <span className="block font-semibold">{row.ticker}</span>
            <span className="text-xs text-slate-600">{row.name}</span>
          </span>
        </span>
        <span className="hidden text-right text-xs font-medium tabular-nums @min-[29rem]/positions:block">
          <span className="sr-only">Portfolio weight </span>
          {formatPercent(weight)}
          <span
            aria-hidden="true"
            className="mt-1.5 block h-1 overflow-hidden rounded-full bg-slate-100"
          >
            <span
              className="public-bar block h-full rounded-full bg-blue-600"
              style={{ width: weight * 100 + '%' }}
            />
          </span>
        </span>
        <span className="text-right tabular-nums @max-[13rem]/positions:col-span-full @max-[13rem]/positions:text-left @min-[23rem]/positions:contents">
          <span className="block font-semibold">
            <span className="sr-only">Market value </span>
            {formatCurrency(row.market_value)}
          </span>
          <span className={'block text-xs ' + (row.gain < 0 ? 'text-red-700' : 'text-emerald-700')}>
            <span className="sr-only">Gain or loss since purchase </span>
            <span className="font-semibold @min-[23rem]/positions:block @min-[23rem]/positions:text-sm">
              {formatProfit(row.gain)}
            </span>{' '}
            <span className="@max-[23rem]/positions:before:content-['('] @max-[23rem]/positions:after:content-[')']">
              {formatSignedPercent(row.returnFraction)}
            </span>
          </span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="col-start-[-2] row-start-1 size-4 text-slate-600 group-open:rotate-90"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
        >
          <path d="m6 3 5 5-5 5" />
        </svg>
      </summary>
      <dl className="mb-3 grid gap-3 rounded-lg bg-slate-50 p-3 text-sm wrap-anywhere @min-[13rem]/positions:grid-cols-2 @min-[26rem]/positions:grid-cols-3">
        {[
          ['Sector', row.sector],
          ['Portfolio weight', formatPercent(weight)],
          ['Units', formatQuantity(row.units)],
          ['Last price', formatCurrency(row.price)],
          ['Average cost', formatCurrency(row.cost)],
          ['Cost basis', formatCurrency(row.cost * row.units)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-slate-600">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

export default function DemoHoldings() {
  const [filter, setFilter] = useState<(typeof filters)[number]>('All')
  const rows = holdings.filter(
    ({ gain }) => filter === 'All' || (filter === 'Gainers' ? gain > 0 : gain < 0),
  )
  return (
    <Card
      title="Holdings"
      aside={
        <ViewSwitch label="Filter holdings" options={filters} value={filter} onChange={setFilter} />
      }
    >
      <p className="mb-3 text-sm text-slate-600" role="status">
        {rows.length} of {holdings.length} positions · Open a holding to see its cost.
      </p>
      <div className="@container/positions">
        <div
          aria-hidden="true"
          className={
            columns +
            ' border-b border-slate-200 py-2 text-right text-xs font-medium text-slate-600 @max-[23rem]/positions:hidden'
          }
        >
          <span className="text-left">Security</span>
          <span className="@max-[29rem]/positions:hidden">Weight</span>
          <span>Market value</span>
          <span>Gain / loss</span>
        </div>
        <ul className="demo-positions divide-y divide-slate-200" aria-label="Demo holdings">
          {rows.map((row) => (
            <li key={row.ticker}>
              <Position row={row} />
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}
