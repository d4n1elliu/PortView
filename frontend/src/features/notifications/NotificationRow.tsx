import { Link } from 'react-router'

import Button from '../../components/ui/Button'
import { LOCALE } from '../../config'
import { formatDate, formatDateTime } from '../../lib/format'
import { FOCUS_OUTLINE, TEXT_LINK } from '../../lib/styles'
import HistoryRow, { UnreadIndicator } from '../alerts/HistoryRow'
import CategoryIcon from './CategoryIcon'
import type { NotificationItem } from './api'
import { categoryLabels, describeNotification } from './describeNotification'

const clock = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit' })

interface RowProps {
  item: NotificationItem
  onToggle?: () => void
  busy?: boolean
}

export default function NotificationRow({ item, onToggle, busy }: RowProps) {
  const { event, is_read: read, occurred_at: timestamp } = item
  const { title, detail, status, path, action } = describeNotification(event)
  const label = read ? 'Mark as unread' : 'Mark as read'
  const date = timestamp ?? (event.category === 'watchlist' ? event.price_date : '')
  const when = timestamp ? formatDateTime(timestamp) : formatDate(date)
  const summary = (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
        {!read && <UnreadIndicator compact={!onToggle} />}
        <span className="font-medium">{categoryLabels[event.category]}</span>
        {timestamp ? (
          <time dateTime={timestamp}>{onToggle ? clock.format(new Date(timestamp)) : when}</time>
        ) : !onToggle && date ? (
          <time dateTime={date}>{when}</time>
        ) : null}
      </div>
      <p className={read ? 'font-medium' : 'font-semibold'}>{title}</p>
      {status && <p className="text-xs font-medium text-slate-600">{status}</p>}
    </>
  )

  if (!onToggle) {
    return (
      <li className={read ? 'text-sm' : 'bg-blue-50/40 text-sm'}>
        <Link
          to={path}
          className="flex items-start gap-3 px-4 py-3 hover:bg-slate-100 focus-visible:-outline-offset-2"
        >
          <CategoryIcon category={event.category} />
          <div className="min-w-0 space-y-1 wrap-anywhere">{summary}</div>
        </Link>
      </li>
    )
  }

  return (
    <HistoryRow
      category={event.category}
      unread={!read}
      action={
        <Button
          variant="secondary"
          className="aria-disabled:cursor-wait"
          aria-label={label + ' for ' + title + ', ' + when}
          aria-disabled={busy}
          onClick={busy ? undefined : onToggle}
        >
          {label}
        </Button>
      }
    >
      {summary}
      <p className="text-slate-600">{detail}</p>
      <Link className={`inline-block py-1 ${TEXT_LINK} ${FOCUS_OUTLINE}`} to={path}>
        {action}
      </Link>
    </HistoryRow>
  )
}
