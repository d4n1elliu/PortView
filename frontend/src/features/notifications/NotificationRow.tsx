import { Link } from 'react-router'

import Button from '../../components/ui/Button'
import { formatDate, formatDateTime } from '../../lib/format'
import { FOCUS_OUTLINE, TEXT_LINK } from '../../lib/styles'
import CategoryIcon from './CategoryIcon'
import type { NotificationItem } from './api'
import { categoryLabels, describeNotification } from './describeNotification'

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
      <CategoryIcon category={event.category} />
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
          {!read && (
            <span className="flex items-center gap-1 font-semibold text-blue-700">
              <span className="size-1.5 rounded-full bg-blue-600" />
              <span className={onToggle ? '' : 'sr-only'}>Unread</span>
            </span>
          )}
          <span className="font-medium">{categoryLabels[event.category]}</span>
          <time dateTime={date}>{when}</time>
        </div>
        <p className={read ? 'font-medium' : 'font-semibold'}>{title}</p>
        {status && <p className="text-xs font-medium text-slate-600">{status}</p>}
        {onToggle && <p className="text-slate-600">{detail}</p>}
      </div>
    </>
  )

  return (
    <li className={read ? 'text-sm' : 'bg-blue-50/40 text-sm'}>
      {onToggle ? (
        <div className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
          <div className="min-w-0 space-y-1">
            <div className="flex items-start gap-3">{summary}</div>
            <Link className={`ml-12 inline-block py-1 ${TEXT_LINK} ${FOCUS_OUTLINE}`} to={path}>
              {action}
            </Link>
          </div>
          <Button
            variant="secondary"
            className="shrink-0 self-start aria-disabled:cursor-wait max-sm:ml-12 sm:self-center"
            aria-label={label + ' for ' + title + ', ' + when}
            aria-disabled={busy}
            onClick={busy ? undefined : onToggle}
          >
            {label}
          </Button>
        </div>
      ) : (
        <Link
          to={path}
          className="flex items-start gap-3 px-4 py-3 hover:bg-slate-100 focus-visible:-outline-offset-2"
        >
          {summary}
        </Link>
      )}
    </li>
  )
}
