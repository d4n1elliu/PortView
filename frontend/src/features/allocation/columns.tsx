import TickerLink from '../../components/TickerLink'
import Badge from '../../components/ui/Badge'
import type { Column } from '../../components/ui/DataTable'
import { formatCurrency, formatDate, formatPoints, NO_VALUE } from '../../lib/format'
import { percent, type Position } from './weights'

function renderName(row: Position) {
  if (row.ticker === null) return <span className="font-semibold">Cash</span>
  return (
    <div className="min-w-0 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2 text-blue-800 [&_a]:font-semibold">
        <TickerLink ticker={row.ticker} />
        {row.concentrated && <Badge tone="warning">Concentrated</Badge>}
      </div>
      <p className="mt-0.5 text-xs text-slate-600">{row.sector}</p>
    </div>
  )
}

function renderValue(row: Position, currency: string) {
  return (
    <>
      <div className="font-medium">
        {row.value === null ? NO_VALUE : formatCurrency(row.value, currency)}
      </div>
      {row.ticker && (
        <div className="mt-0.5 text-xs text-slate-600">
          {row.price_status === 'missing' ? (
            <Badge tone="warning">Missing price</Badge>
          ) : (
            <>
              {row.price_status === 'stale' && (
                <span className="font-medium text-amber-800">Stale · </span>
              )}
              {row.price_date && (
                <time dateTime={row.price_date}>{formatDate(row.price_date)}</time>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}

function renderDrift(row: Position) {
  if (row.drift_pp === null) return NO_VALUE
  const drift = Number(row.drift_pp)
  const tone = drift > 0 ? 'text-amber-800' : drift < 0 ? 'text-blue-700' : 'text-emerald-700'
  return (
    <div className={tone}>
      <span className="inline-flex items-center gap-1 font-semibold">
        {row.outside_limit && (
          <svg
            role="img"
            aria-label="Drift alert"
            className="size-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3 2 20h20L12 3Zm0 6v5m0 3h.01" />
          </svg>
        )}
        {formatPoints(drift / 100)}
      </span>
      <p className="text-xs">
        {drift > 0 ? 'Overweight' : drift < 0 ? 'Underweight' : 'On target'}
      </p>
    </div>
  )
}

function renderWeightBar(row: Position) {
  if (row.weight_pct === null && row.target_pct === null) return null
  return (
    <div aria-hidden="true" className="relative h-2 rounded-full bg-slate-100">
      {row.weight_pct !== null && (
        <div
          className={'h-full rounded-full ' + (row.ticker === null ? 'bg-teal-600' : 'bg-blue-600')}
          style={{ width: row.weight_pct + '%' }}
        />
      )}
      {row.target_pct !== null && (
        <span
          className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-slate-900 ring-1 ring-white"
          style={{ left: row.target_pct + '%' }}
        />
      )}
    </div>
  )
}

function numeric(value: string | null) {
  return value === null ? null : Number(value)
}

export function positionColumns(currency: string, targets: boolean, projected: boolean) {
  const columns: Column<Position>[] = [
    {
      header: 'Position',
      className: 'min-w-44 max-w-60',
      sortKey: 'ticker',
      sortValue: (row) => row.ticker ?? 'Cash',
      render: renderName,
    },
    {
      header: 'Value',
      align: 'right',
      sortKey: 'value',
      sortValue: (row) => numeric(row.value),
      render: (row) => renderValue(row, currency),
    },
    {
      header: 'Portfolio share',
      className: 'min-w-40 w-1/4',
      render: renderWeightBar,
    },
    {
      header: 'Current',
      align: 'right',
      sortKey: 'weight',
      sortValue: (row) => numeric(row.weight_pct),
      render: (row) => <span className="font-semibold">{percent(row.weight_pct)}</span>,
    },
  ]
  if (targets) {
    columns.push(
      {
        header: 'Target',
        align: 'right',
        sortKey: 'target',
        sortValue: (row) => numeric(row.target_pct),
        render: (row) => percent(row.target_pct),
      },
      {
        header: 'Drift',
        align: 'right',
        sortKey: 'drift',
        sortValue: (row) => numeric(row.drift_pp),
        render: renderDrift,
      },
    )
  }
  if (projected) {
    columns.push({
      header: 'Projected',
      align: 'right',
      sortKey: 'projected',
      sortValue: (row) => numeric(row.projected_pct),
      render: (row) => <span className="font-medium">{percent(row.projected_pct)}</span>,
    })
  }
  return columns
}
