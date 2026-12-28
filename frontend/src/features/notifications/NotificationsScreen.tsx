import { useRef, useState } from 'react'
import { Link } from 'react-router'

import { messageFrom } from '../../api/client'
import Button from '../../components/ui/Button'
import Checkbox from '../../components/ui/Checkbox'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { LOCALE } from '../../config'
import PageHeader from '../../layouts/PageHeader'
import { toIsoDate } from '../../lib/dates'
import { FOCUS_OUTLINE, HEADER_LINK, MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import { ROUTES } from '../../routes'
import HistoryCard from '../alerts/HistoryCard'
import HistoryLayout from '../alerts/HistoryLayout'
import NotificationRow from './NotificationRow'
import { markAllRead, setNotificationRead } from './api'
import type { Category, NotificationItem } from './api'
import { categoryLabels } from './describeNotification'
import { notificationDay, periodStart, type Period } from './notificationDates'
import { useNotificationPage, useNotifications } from './useNotifications'

const PAGE_SIZE = 10
const periods = { all: 'All dates', week: '7 days', month: '30 days' }

interface Filters {
  category: Category | ''
  period: Period
  unreadOnly: boolean
}

const defaults: Filters = { category: '', period: 'all', unreadOnly: false }

export default function NotificationsScreen() {
  const [filters, setFilters] = useState(defaults)
  const { category, period, unreadOnly } = filters
  const since = periodStart(period)
  const [offset, setOffset] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const summary = useRef<HTMLParagraphElement>(null)
  const notifications = useNotifications()
  const muted = notifications?.counts?.muted_categories ?? []
  const { state, reload, isRefreshing } = useNotificationPage({
    limit: PAGE_SIZE,
    offset,
    category,
    since,
    unreadOnly,
  })
  const page = state.status === 'loaded' ? state.data : null
  const busy = saving || isRefreshing
  const filtered = category || since || unreadOnly
  const scope = [
    since && 'Last ' + periods[period],
    unreadOnly && 'Unread only',
    page &&
      page.total > page.limit &&
      page.unread > 0 &&
      '“Mark all” applies to every matching page',
  ]
    .filter(Boolean)
    .join(' · ')

  function changePage(next: number) {
    setError('')
    setNotice('')
    setOffset(next)
  }

  function filter(change: Partial<Filters>) {
    if (saving) return
    changePage(0)
    setFilters({ ...filters, ...change })
  }

  function refresh() {
    setError('')
    setNotice('')
    reload()
    notifications?.refresh()
  }

  async function update(item?: NotificationItem) {
    if (!page || busy) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (item) {
        await setNotificationRead(item.id, !item.is_read)
        setNotice(item.is_read ? 'Marked as unread.' : 'Marked as read.')
      } else {
        await markAllRead(category, page.as_of, since)
        setNotice('Marked all matching notifications as read.')
      }
      notifications?.refresh()
      if (unreadOnly || !item) summary.current?.focus()
      if (unreadOnly && offset > 0 && (!item || page.items.length === 1)) {
        setOffset(item ? offset - PAGE_SIZE : 0)
      } else {
        reload()
      }
    } catch (err) {
      setError(messageFrom(err, 'Could not update notifications. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Review portfolio alerts, report deliveries and account activity."
      >
        <Link to={ROUTES.notificationPreferences} className={HEADER_LINK}>
          Notification preferences
        </Link>
      </PageHeader>
      <HistoryLayout
        view="inbox"
        count={page?.unread}
        label="unread in this view"
        onClear={filtered && !saving ? () => filter(defaults) : undefined}
        filters={
          <fieldset disabled={saving} className="contents">
            <div className="min-w-0 space-y-1.5">
              <p className="font-medium">Date range</p>
              <ViewSwitch<Period>
                label="Filter notifications by date"
                options={['all', 'week', 'month']}
                labels={periods}
                value={period}
                onChange={(period) => filter({ period })}
              />
            </div>
            <label className="min-w-0 space-y-1.5 font-medium max-sm:w-full">
              <span className="block">Category</span>
              <select
                aria-label="Filter notifications by category"
                value={category}
                onChange={(event) => filter({ category: event.target.value as Category | '' })}
                className={`${TEXT_INPUT} ${FOCUS_OUTLINE} font-normal`}
              >
                <option value="">All categories</option>
                {Object.entries(categoryLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <Checkbox
              label="Unread only"
              checked={unreadOnly}
              onChange={(unreadOnly) => filter({ unreadOnly })}
            />
          </fieldset>
        }
      >
        {muted.length > 0 && (
          <p className={MUTED_TEXT + ' mb-4 rounded-lg border border-slate-200 bg-white px-4 py-3'}>
            The bell skips{' '}
            {new Intl.ListFormat(LOCALE).format(muted.map((key) => categoryLabels[key]))}. These
            notifications still appear in your inbox.
          </p>
        )}
        <HistoryCard
          title={category ? categoryLabels[category] : 'Inbox'}
          listLabel="Notification history"
          unit="notification"
          context={scope}
          state={state}
          dayOf={notificationDay}
          today={page ? toIsoDate(new Date(page.as_of)) : undefined}
          busy={busy}
          error={error}
          notice={notice}
          summaryRef={summary}
          onRefresh={refresh}
          onPage={changePage}
          action={
            <Button disabled={!page?.unread || busy} onClick={() => update()}>
              Mark all as read
              {category && <span className="sr-only"> in {categoryLabels[category]}</span>}
              {since && <span className="sr-only"> in the last {periods[period]}</span>}
            </Button>
          }
          empty={
            <p>
              {unreadOnly
                ? 'No unread notifications.'
                : filtered
                  ? 'No notifications match these filters.'
                  : 'No notifications yet.'}
            </p>
          }
        >
          {(item) => <NotificationRow item={item} busy={busy} onToggle={() => update(item)} />}
        </HistoryCard>
      </HistoryLayout>
    </>
  )
}
