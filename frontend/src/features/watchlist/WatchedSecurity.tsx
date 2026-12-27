import TickerLink from '../../components/TickerLink'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import { formatCurrency, formatDate, formatSignedPercent, NO_VALUE } from '../../lib/format'
import { MUTED_TEXT } from '../../lib/styles'
import type { WatchlistItem } from './api'

function TargetStatus({ item }: { item: WatchlistItem }) {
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
      const move = Number(item.move_to_target)
      const change = Math.abs(move) < 0.0005 ? 'Under 0.1%' : formatSignedPercent(move)
      return <span className="text-sm tabular-nums">{change} to target</span>
    }
  }
}

interface Props {
  item: WatchlistItem
  onEdit: () => void
  onRemove: () => void
}

export default function WatchedSecurity({ item, onEdit, onRemove }: Props) {
  const { ticker, target, currency, price_date, price_status } = item
  const action = target ? 'Edit target' : 'Set target'
  return (
    <li className="grid grid-cols-2 items-center gap-4 px-5 py-4 text-sm sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1fr_auto]">
      <div className="col-span-2 min-w-0 lg:col-span-1">
        <div className="flex items-center gap-2 text-base">
          <TickerLink ticker={ticker} />
          <span className="text-xs font-medium text-slate-500">{currency}</span>
        </div>
        <p className="mt-0.5 wrap-anywhere text-slate-600">{item.name}</p>
      </div>
      <div className="space-y-1">
        <p className={MUTED_TEXT}>Latest close</p>
        <p className="font-medium tabular-nums wrap-anywhere">
          {item.close ? formatCurrency(item.close, currency, 6) : NO_VALUE}
        </p>
        <div className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
          {price_date && formatDate(price_date)}
          {price_status !== 'current' && (
            <Badge tone="warning">{price_status === 'stale' ? 'Stale' : 'Missing price'}</Badge>
          )}
        </div>
      </div>
      <div className="space-y-1 self-start">
        <p className={MUTED_TEXT}>Price target</p>
        <p className="font-medium tabular-nums wrap-anywhere">
          {target ? formatCurrency(target.price, currency, 6) : NO_VALUE}
        </p>
        {target && (
          <p className="text-xs text-slate-500">
            {target.direction === 'at_or_above' ? 'At or above' : 'At or below'}
          </p>
        )}
      </div>
      <div className="col-span-2 sm:col-span-1">
        <TargetStatus item={item} />
      </div>
      <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1 sm:justify-end">
        <Button variant="secondary" aria-label={action + ' for ' + ticker} onClick={onEdit}>
          {action}
        </Button>
        <button
          type="button"
          className="rounded-md px-2 py-2 font-medium text-slate-600 hover:bg-red-50 hover:text-red-700"
          aria-label={'Remove ' + ticker}
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
    </li>
  )
}
