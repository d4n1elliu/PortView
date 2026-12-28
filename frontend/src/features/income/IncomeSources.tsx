import { useState } from 'react'

import TickerLink from '../../components/TickerLink'
import Card from '../../components/ui/Card'
import DataTable, { type Column } from '../../components/ui/DataTable'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { LOCALE } from '../../config'
import { LAYOUTS, useTableLayout } from '../../hooks/useTableLayout'
import { formatCurrency, formatDate, formatPercent } from '../../lib/format'
import { FOCUS_OUTLINE, MUTED_TEXT } from '../../lib/styles'
import type { HoldingIncome, IncomeComparison, SectorIncome } from './api'

const yieldFormat = new Intl.NumberFormat(LOCALE, {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

interface Props {
  comparison: IncomeComparison
  asOf: string
  onShowPayments: (ticker: string) => void
}

function yieldLabel(row: HoldingIncome) {
  if (row.yield_status === 'closed') return 'Closed'
  if (row.yield_status === 'traded') return 'Traded in last 12 months'
  if (row.yield_on_cost === null) return 'Check trades'
  return yieldFormat.format(Number(row.yield_on_cost))
}

function share(row: SectorIncome) {
  return (
    <div className="flex items-center justify-end gap-3">
      <div
        aria-hidden="true"
        className="h-2 w-24 flex-1 overflow-hidden rounded-full bg-slate-100 sm:max-w-32"
      >
        <div
          className="h-full rounded-full bg-blue-600"
          style={{ width: Number(row.share) * 100 + '%' }}
        />
      </div>
      <span className="w-14 text-right">{formatPercent(Number(row.share))}</span>
    </div>
  )
}

export default function IncomeSources({ comparison, asOf, onShowPayments }: Props) {
  const [group, setGroup] = useState<'Holding' | 'Sector'>('Holding')
  const [layout, setLayout] = useTableLayout()
  const { currency, holdings, sectors } = comparison
  const byHolding = group === 'Holding'
  const label = 'Income by ' + group.toLowerCase() + ' in ' + currency
  const money = (value: string) => formatCurrency(value, currency)

  function payments(row: HoldingIncome) {
    return (
      <button
        type="button"
        className={
          'min-h-11 rounded text-sm font-medium text-blue-800 hover:underline sm:min-h-9 ' +
          FOCUS_OUTLINE
        }
        aria-label={'View payments for ' + row.ticker}
        onClick={() => onShowPayments(row.ticker)}
      >
        View payments <span aria-hidden="true">→</span>
      </button>
    )
  }

  const amounts: Column<SectorIncome>[] = [
    {
      header: 'Net income',
      align: 'right',
      className: 'font-semibold',
      render: (row) => money(row.total),
      sortValue: (row) => Number(row.total),
    },
    {
      header: 'Share',
      align: 'right',
      render: share,
      sortValue: (row) => Number(row.share),
    },
  ]
  return (
    <Card
      title={asOf.slice(0, 4) + ' income by ' + group.toLowerCase() + ' (' + currency + ')'}
      padded={false}
      aside={
        <div className="flex flex-wrap gap-2">
          <ViewSwitch
            label="Group income by"
            options={['Holding', 'Sector'] as const}
            value={group}
            onChange={setGroup}
          />
          <ViewSwitch
            label="Income sources layout"
            options={LAYOUTS}
            value={layout}
            onChange={setLayout}
          />
        </div>
      }
    >
      {layout === 'Cards' ? (
        <ul
          aria-label={label}
          className="grid gap-3 border-t border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2 sm:px-6 sm:py-4 lg:grid-cols-3"
        >
          {(byHolding ? holdings : sectors).map((item: HoldingIncome | SectorIncome) => {
            const holding = 'ticker' in item ? item : null
            return (
              <li
                key={holding?.ticker ?? item.sector}
                className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm tabular-nums wrap-anywhere shadow-xs"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  {holding ? (
                    <span className="text-base text-blue-800 [&_a]:font-semibold">
                      <TickerLink ticker={holding.ticker} />
                    </span>
                  ) : (
                    <span className="font-medium">{item.sector}</span>
                  )}
                  <span className="text-base font-semibold">{money(item.total)}</span>
                </div>
                {share(item)}
                {holding && (
                  <>
                    <dl className="mt-auto space-y-1 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap justify-between gap-x-2">
                        <dt className="text-slate-600">Last 12 months</dt>
                        <dd>{money(holding.trailing_income)}</dd>
                      </div>
                      <div className="flex flex-wrap justify-between gap-x-2">
                        <dt className="text-slate-600">Yield on cost</dt>
                        <dd>{yieldLabel(holding)}</dd>
                      </div>
                    </dl>
                    <div className="-mb-2">{payments(holding)}</div>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      ) : byHolding ? (
        <DataTable<HoldingIncome>
          label={label}
          compactHeaders
          rows={holdings}
          getRowKey={(row) => row.ticker}
          columns={[
            {
              header: 'Holding',
              render: (row) => (
                <span className="text-blue-800 [&_a]:font-semibold">
                  <TickerLink ticker={row.ticker} />
                </span>
              ),
              sortValue: (row) => row.ticker,
            },
            ...amounts,
            {
              header: 'Last 12 months',
              align: 'right',
              render: (row) => money(row.trailing_income),
              sortValue: (row) => Number(row.trailing_income),
            },
            {
              header: 'Yield on cost',
              align: 'right',
              render: yieldLabel,
              sortValue: (row) => (row.yield_on_cost === null ? null : Number(row.yield_on_cost)),
            },
            { header: 'History', align: 'right', render: payments },
          ]}
        />
      ) : (
        <DataTable<SectorIncome>
          label={label}
          compactHeaders
          rows={sectors}
          getRowKey={(row) => row.sector}
          columns={[
            {
              header: 'Sector',
              render: (row) => row.sector,
              sortValue: (row) => row.sector,
              className: 'wrap-anywhere',
            },
            ...amounts,
          ]}
        />
      )}
      {byHolding && (
        <p className={MUTED_TEXT + ' border-t border-slate-100 px-4 py-4 sm:px-6'}>
          Yield on cost divides net income for the 12 months through {formatDate(asOf)} by the
          holding’s cost, including buy fees. It requires an open position with complete trade
          history and no purchases or sales during those 12 months.
        </p>
      )}
    </Card>
  )
}
