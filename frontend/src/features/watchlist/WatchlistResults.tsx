import DayChange from '../../components/DayChange'
import TickerLink from '../../components/TickerLink'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import DataTable, { type Column } from '../../components/ui/DataTable'
import TrashIcon from '../../components/ui/TrashIcon'
import { sortRows } from '../../hooks/useSortedRows'
import { formatCurrency, formatDate, formatSignedPercent, NO_VALUE } from '../../lib/format'
import type { SortBy } from '../../lib/sorting'
import type { WatchlistItem } from './api'

function Security({ item }: { item: WatchlistItem }) {
  return (
    <div className="min-w-0 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-x-2 text-blue-800 [&_a]:font-semibold">
        <TickerLink ticker={item.ticker} />
        <span className="text-xs font-medium text-slate-600">{item.currency}</span>
      </div>
      <p className="mt-0.5 text-xs text-slate-600">{item.name}</p>
    </div>
  )
}

function LatestClose({ item }: { item: WatchlistItem }) {
  if (!item.close || !item.price_date || item.price_status === 'missing') {
    return <Badge tone="warning">Missing price</Badge>
  }
  return (
    <>
      <div className="font-medium">{formatCurrency(item.close, item.currency, 6)}</div>
      <div className="mt-0.5 text-xs text-slate-600">
        {item.price_status === 'stale' && (
          <span className="mr-1 font-medium text-amber-800">Stale</span>
        )}
        <time dateTime={item.price_date}>{formatDate(item.price_date)}</time>
      </div>
    </>
  )
}

function Target({ item }: { item: WatchlistItem }) {
  if (!item.target) return NO_VALUE
  return (
    <>
      <div className="font-medium">{formatCurrency(item.target.price, item.currency, 6)}</div>
      <div className="mt-0.5 text-xs text-slate-600">
        {item.target.direction === 'at_or_above' ? 'At or above' : 'At or below'}
      </div>
    </>
  )
}

function distance(item: WatchlistItem) {
  return item.status === 'pending' && item.move_to_target != null
    ? Math.abs(Number(item.move_to_target))
    : null
}

function TargetStatus({ item, largest }: { item: WatchlistItem; largest: number }) {
  switch (item.status) {
    case 'review':
      return <Badge tone="warning">Review split</Badge>
    case 'unavailable':
      return <Badge tone="warning">Target paused</Badge>
    case 'reached':
      return <Badge tone="positive">Reached</Badge>
    case 'watching':
      return <Badge tone="neutral">Watching</Badge>
    case 'pending': {
      const gap = distance(item)
      if (gap === null || !largest) return NO_VALUE
      const change = gap < 0.0005 ? 'Under 0.1%' : formatSignedPercent(Number(item.move_to_target))
      return (
        <div className="inline-flex w-full min-w-0 flex-col gap-1.5 text-sm font-medium tabular-nums">
          <span>{change} to target</span>
          <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full min-w-px rounded-full bg-blue-600"
              style={{ width: (gap / largest) * 100 + '%' }}
            />
          </div>
        </div>
      )
    }
  }
}

interface Props {
  items: WatchlistItem[]
  visible: WatchlistItem[]
  cards: boolean
  sort: SortBy<string>
  onSort: (key: string) => void
  onEdit: (item: WatchlistItem) => void
  onRemove: (item: WatchlistItem) => void
}

export default function WatchlistResults({
  items,
  visible,
  cards,
  sort,
  onSort,
  onEdit,
  onRemove,
}: Props) {
  const largest = items.reduce((max, item) => Math.max(max, distance(item) ?? 0), 0)

  function actions(item: WatchlistItem) {
    const action = item.target ? 'Edit target' : 'Set target'
    return (
      <div className="flex items-center justify-end gap-2">
        <Button
          variant="secondary"
          className={cards ? 'flex-1' : ''}
          aria-label={action + ' for ' + item.ticker}
          aria-haspopup="dialog"
          onClick={() => onEdit(item)}
        >
          {action}
        </Button>
        <button
          type="button"
          className="grid size-11 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-red-50 hover:text-red-700 sm:size-10"
          aria-label={'Remove ' + item.ticker}
          title={'Remove ' + item.ticker + ' from watchlist'}
          aria-haspopup="dialog"
          onClick={() => onRemove(item)}
        >
          <TrashIcon />
        </button>
      </div>
    )
  }

  const columns: Column<WatchlistItem>[] = [
    {
      header: 'Security',
      className: 'w-1/4 min-w-44 max-w-72',
      sortKey: 'ticker',
      sortValue: (item) => item.ticker,
      render: (item) => <Security item={item} />,
    },
    { header: 'Latest close', align: 'right', render: (item) => <LatestClose item={item} /> },
    {
      header: 'Day change',
      align: 'right',
      sortKey: 'day_change',
      sortValue: (item) => (item.day_change == null ? null : Number(item.day_change)),
      render: (item) => <DayChange price={item} />,
    },
    { header: 'Price target', align: 'right', render: (item) => <Target item={item} /> },
    {
      header: 'Target distance',
      sortKey: 'distance',
      sortValue: distance,
      align: 'right',
      render: (item) => <TargetStatus item={item} largest={largest} />,
    },
    { header: 'Actions', align: 'right', render: actions },
  ]
  const sorted = sortRows(visible, columns, sort)
  return (
    <>
      {cards ? (
        <ul
          aria-label="Watched securities"
          className="grid gap-3 border-t border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2 sm:px-6 sm:py-4 lg:grid-cols-3"
        >
          {sorted.map((item) => (
            <li
              key={item.ticker}
              className="flex min-w-0 flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm tabular-nums wrap-anywhere shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 text-base">
                  <Security item={item} />
                </div>
                <div className="max-w-1/2 text-right">
                  <p className="mb-1 text-xs text-slate-600">Day change</p>
                  <DayChange price={item} />
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-2">
                <div>
                  <dt className="mb-1 text-xs text-slate-600">Latest close</dt>
                  <dd>
                    <LatestClose item={item} />
                  </dd>
                </div>
                <div className="text-right">
                  <dt className="mb-1 text-xs text-slate-600">Price target</dt>
                  <dd>
                    <Target item={item} />
                  </dd>
                </div>
              </dl>
              <div className="mt-auto">
                <TargetStatus item={item} largest={largest} />
              </div>
              <div className="border-t border-slate-100 pt-3">{actions(item)}</div>
            </li>
          ))}
        </ul>
      ) : (
        <DataTable
          compactHeaders
          label="Watched securities"
          rows={sorted}
          columns={columns}
          getRowKey={(item) => item.ticker}
          sort={sort}
          onSort={onSort}
        />
      )}
      <div className="space-y-1 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-6">
        <p>Day change compares split-adjusted closes on consecutive weekdays.</p>
        {visible.some((item) => item.status === 'pending') && (
          <p>
            Longer bars mean a larger price move is needed, relative to the largest pending gap on
            your watchlist.
          </p>
        )}
      </div>
    </>
  )
}
