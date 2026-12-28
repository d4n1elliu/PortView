import { useState } from 'react'

import Badge from '../../components/ui/Badge'
import Card from '../../components/ui/Card'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { formatCurrency, formatPercent, formatProfit, formatQuantity } from '../../lib/format'
import { holdings, total } from './portfolio'

const filters = ['All', 'Gainers', 'Losers'] as const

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
      <p className="mb-2 text-sm text-slate-600" role="status">
        {rows.length} of {holdings.length} positions · Gain or loss since purchase
      </p>
      <ul className="@container/positions divide-y divide-slate-200" aria-label="Demo holdings">
        {rows.map((row) => (
          <li key={row.ticker}>
            <details className="group">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 rounded-md py-3 text-sm hover:bg-slate-50">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  className="size-4 shrink-0 text-slate-600 group-open:rotate-90"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                >
                  <path d="m6 3 5 5-5 5" />
                </svg>
                <span className="mr-auto min-w-0 flex-1 wrap-anywhere">
                  <span className="block font-semibold">{row.ticker}</span>
                  <span className="text-slate-600">{row.name}</span>
                </span>
                <span className="min-w-0 text-right tabular-nums wrap-anywhere @max-[13rem]/positions:w-full @max-[13rem]/positions:text-left">
                  <span className="mb-1 block font-semibold">
                    {formatCurrency(row.market_value)}
                  </span>
                  <Badge tone={row.gain < 0 ? 'negative' : 'positive'}>
                    {formatProfit(row.gain)}
                  </Badge>
                </span>
              </summary>
              <dl className="mb-3 grid gap-3 @min-[13rem]/positions:grid-cols-2 rounded-lg bg-slate-50 p-3 text-sm wrap-anywhere">
                {[
                  ['Sector', row.sector],
                  ['Portfolio weight', formatPercent(Number(row.market_value) / total)],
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
          </li>
        ))}
      </ul>
    </Card>
  )
}
