import { useRef, useState } from 'react'
import { Link } from 'react-router'

import { messageFrom } from '../../api/client'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import { LOCALE } from '../../config'
import { formatCount, formatRange } from '../../lib/format'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import NotificationRow from './NotificationRow'
import { markAllRead, setNotificationRead } from './api'
import type { Category, NotificationItem } from './api'
import { categoryLabels } from './describeNotification'
import { useNotificationPage, useNotifications } from './useNotifications'

const PAGE_SIZE = 10

function Inbox({ category, unreadOnly }: { category: Category | ''; unreadOnly: boolean }) {
  const [offset, setOffset] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const summary = useRef<HTMLParagraphElement>(null)
  const notifications = useNotifications()
  const { state, reload, isRefreshing } = useNotificationPage({
    limit: PAGE_SIZE,
    offset,
    category,
    unreadOnly,
  })
  const page = state.status === 'loaded' && state.data.offset === offset ? state.data : null

  function changePage(next: number) {
    if (saving) return
    setError('')
    setNotice('')
    setOffset(next)
    summary.current?.focus()
  }

  function refresh() {
    setError('')
    setNotice('')
    reload()
    notifications?.refresh()
  }

  async function update(item?: NotificationItem) {
    if (!page || saving || isRefreshing) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (item) {
        await setNotificationRead(item.id, !item.is_read)
        setNotice(item.is_read ? 'Marked as unread.' : 'Marked as read.')
      } else {
        await markAllRead(category, page.as_of)
        setNotice('Marked all matching notifications as read.')
      }
      notifications?.refresh()
      if (unreadOnly || !item) summary.current?.focus()
      if (unreadOnly && offset > 0 && (!item || page.items.length === 1)) {
        setOffset(item ? offset - PAGE_SIZE : 0)
        return
      }
      reload()
    } catch (err) {
      setError(messageFrom(err, 'Could not update notifications. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card
      title={category ? categoryLabels[category] : 'Inbox'}
      padded={false}
      aside={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            disabled={saving || isRefreshing || state.status === 'loading'}
            onClick={refresh}
          >
            Refresh
          </Button>
          <Button
            className="transition-none!"
            disabled={!page?.unread || saving || isRefreshing}
            onClick={() => update()}
          >
            Mark all as read
            {category && <span className="sr-only"> in {categoryLabels[category]}</span>}
          </Button>
        </div>
      }
    >
      <p ref={summary} tabIndex={-1} className={MUTED_TEXT + ' px-4 pb-4 sm:px-6'} role="status">
        {page ? (
          <>
            {page.total > PAGE_SIZE && page.items.length > 0
              ? formatRange(offset, page.items.length, page.total)
              : formatCount(page.total, 'notification', 'notifications')}
            {' · '}
            {page.unread} unread
            <span className="sr-only"> {notice}</span>
          </>
        ) : state.status === 'error' ? null : (
          'Loading notifications…'
        )}
      </p>
      {state.status === 'error' && (
        <LoadError className="px-4 pb-4 sm:px-6" message={state.message} onRetry={refresh} />
      )}
      {error && (
        <div className="px-4 pb-4 sm:px-6">
          <Alert variant="error">{error}</Alert>
        </div>
      )}
      {page && (
        <div className="min-w-0 border-t border-slate-200" aria-busy={saving || isRefreshing}>
          {page.items.length === 0 ? (
            <div className="p-6 text-center text-sm">
              {offset > 0 ? (
                <Button variant="secondary" onClick={() => changePage(0)}>
                  Return to first page
                </Button>
              ) : (
                <p>{unreadOnly ? 'No unread notifications.' : 'No notifications yet.'}</p>
              )}
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-200" aria-label="Notification history">
                {page.items.map((item) => (
                  <NotificationRow
                    key={item.id}
                    item={item}
                    busy={saving || isRefreshing}
                    onToggle={() => update(item)}
                  />
                ))}
              </ul>
              <Pagination
                pageSize={PAGE_SIZE}
                offset={offset}
                total={page.total}
                onChange={changePage}
              />
            </>
          )}
        </div>
      )}
    </Card>
  )
}

export default function NotificationsScreen() {
  const muted = useNotifications()?.counts?.muted_categories ?? []
  const [category, setCategory] = useState<Category | ''>('')
  const [unreadOnly, setUnreadOnly] = useState(false)

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <Link to={ROUTES.notificationPreferences} className={TEXT_LINK + ' text-sm'}>
            Notification preferences
          </Link>
        </div>
        <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-2 sm:w-auto">
          <select
            aria-label="Filter notifications by category"
            value={category}
            onChange={(event) => setCategory(event.target.value as Category | '')}
            className={`${TEXT_INPUT} ${FOCUS_OUTLINE} sm:w-auto`}
          >
            <option value="">All categories</option>
            {Object.entries(categoryLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(event) => setUnreadOnly(event.target.checked)}
              className="size-4 accent-slate-900"
            />
            Unread only
          </label>
        </div>
      </div>
      {muted.length > 0 && (
        <p className={MUTED_TEXT}>
          The bell skips{' '}
          {new Intl.ListFormat(LOCALE).format(muted.map((key) => categoryLabels[key]))}. These
          notifications still appear in your inbox.
        </p>
      )}
      <Inbox key={category + unreadOnly} category={category} unreadOnly={unreadOnly} />
    </>
  )
}
