import { Link } from 'react-router'

import Button from '../../components/ui/Button'
import { formatDate, formatDateTime } from '../../lib/format'
import { FOCUS_OUTLINE, TEXT_LINK } from '../../lib/styles'
import type { Category, NotificationItem } from './api'
import { categoryLabels, describeNotification } from './describeNotification'

const icons: Record<Category, { colour: string; path: string }> = {
  health: {
    colour: 'bg-teal-50 text-teal-700',
    path: 'M2 12h5l3-8 4 16 3-8h5',
  },
  watchlist: {
    colour: 'bg-blue-50 text-blue-700',
    path: 'M3 17l6-6 4 4 8-9m-7 0h7v7',
  },
  reports: {
    colour: 'bg-violet-50 text-violet-700',
    path: 'M5 3h10l4 4v14H5z M14 3v5h5M9 12h6m-6 4h4',
  },
  security: {
    colour: 'bg-amber-50 text-amber-800',
    path: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8.5 11.5l2.5 2.5 5-5',
  },
}

interface RowProps {
  item: NotificationItem
  onToggle?: () => void
  busy?: boolean
}

export default function NotificationRow({ item, onToggle, busy }: RowProps) {
  const { event, is_read: read, occurred_at: timestamp } = item
  const { title, detail, status, path, action } = describeNotification(event)
  const icon = icons[event.category]
  const label = read ? 'Mark as unread' : 'Mark as read'
  const date = timestamp ?? (event.category === 'watchlist' ? event.price_date : '')
  const when = timestamp ? formatDateTime(timestamp) : formatDate(date)
  const summary = (
    <>
      <span className={`grid size-9 shrink-0 place-items-center rounded-full ${icon.colour}`}>
        <svg
          aria-hidden="true"
          className="size-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d={icon.path} />
        </svg>
      </span>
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
