import { useCallback, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { messageFrom } from '../../api/client'
import TickerLink from '../../components/TickerLink'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { useApiQuery } from '../../hooks/useApiQuery'
import PageHeader from '../../layouts/PageHeader'
import { formatCurrency, formatDate } from '../../lib/format'
import {
  ACTION_BUTTON,
  FOCUS_OUTLINE,
  HEADER_LINK,
  HEADER_SHORTCUT,
  MUTED_TEXT,
  TEXT_INPUT,
} from '../../lib/styles'
import { PRICE_ALERT_SETTINGS, ROUTES } from '../../routes'
import HistoryCard from '../alerts/HistoryCard'
import HistoryLayout from '../alerts/HistoryLayout'
import HistoryRow, { UnreadIndicator } from '../alerts/HistoryRow'
import { useNotifications } from '../notifications/useNotifications'
import { listPriceAlerts, markAlertsRead } from './api'
import type { PriceAlert } from './api'

const PAGE_SIZE = 10

function AlertRow({ item, busy, onRead }: { item: PriceAlert; busy: boolean; onRead: () => void }) {
  const { ticker, price_date, currency, target } = item
  return (
    <HistoryRow
      category="watchlist"
      unread={!item.is_read}
      action={
        !item.is_read && (
          <Button
            variant="secondary"
            aria-label={'Mark as read for ' + ticker + ' on ' + formatDate(price_date)}
            aria-disabled={busy}
            onClick={busy ? undefined : onRead}
          >
            Mark as read
          </Button>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2 text-base">
        <TickerLink ticker={ticker} />
        {item.is_read ? <Badge tone="neutral">Read</Badge> : <UnreadIndicator />}
      </div>
      <dl className="grid max-w-sm grid-cols-2 gap-3 tabular-nums">
        <div>
          <dt className="text-xs text-slate-600">Close ({currency})</dt>
          <dd className="font-semibold">{formatCurrency(item.close, currency, 6)}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600">
            {target.direction === 'at_or_above' ? 'At or above' : 'At or below'}
          </dt>
          <dd className="font-medium">{formatCurrency(target.price, currency, 6)}</dd>
        </div>
      </dl>
    </HistoryRow>
  )
}

export default function PriceAlertsScreen() {
  const notifications = useNotifications()
  const [params, setParams] = useSearchParams()
  const unreadOnly = params.get('unread') === '1'
  const [search, setSearch] = useState('')
  const ticker = search.trim()
  const [offset, setOffset] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const summary = useRef<HTMLParagraphElement>(null)
  const load = useCallback(
    (signal: AbortSignal) => listPriceAlerts(unreadOnly, PAGE_SIZE, offset, signal, ticker),
    [unreadOnly, offset, ticker],
  )
  const { state, reload, isRefreshing } = useApiQuery(load, { keepPreviousData: 'reload' })
  const page = state.status === 'loaded' ? state.data : null
  const unreadIds = page?.items.filter((item) => !item.is_read).map((item) => item.id) ?? []
  const busy = saving || isRefreshing

  function changePage(next: number) {
    setOffset(next)
    setError('')
    setNotice('')
  }

  function filter(unread: boolean, value: string) {
    if (saving) return
    changePage(0)
    setSearch(value)
    if (unread !== unreadOnly) setParams(unread ? { unread: '1' } : {}, { replace: true })
  }

  async function markRead(ids: number[]) {
    if (busy || !page) return
    setError('')
    setNotice('')
    setSaving(true)
    try {
      await markAlertsRead(ids)
      notifications?.refresh()
      setNotice(ids.length === 1 ? 'Marked as read.' : 'Marked this page as read.')
      summary.current?.focus()
      if (unreadOnly && offset > 0 && page.total - ids.length <= offset) {
        setOffset(offset - PAGE_SIZE)
      } else {
        reload()
      }
    } catch (err) {
      setError(messageFrom(err, 'Could not mark price alerts as read.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Price alerts"
        description="Compare each daily close with the watchlist target in place at the time."
      >
        <Link className={HEADER_SHORTCUT} to={PRICE_ALERT_SETTINGS}>
          Email preferences
        </Link>
        <Link className={HEADER_LINK} to={ROUTES.watchlist}>
          Back to watchlist
        </Link>
      </PageHeader>
      <HistoryLayout
        view="price"
        count={page?.unread}
        label="unread in this view"
        onClear={(search || unreadOnly) && !saving ? () => filter(false, '') : undefined}
        filters={
          <fieldset disabled={saving} className="contents">
            <div className="min-w-0 space-y-1.5">
              <p className="font-medium">Read status</p>
              <ViewSwitch
                label="Filter alerts"
                options={['all', 'unread'] as const}
                labels={{ all: 'All alerts', unread: page ? `Unread (${page.unread})` : 'Unread' }}
                value={unreadOnly ? 'unread' : 'all'}
                onChange={(value) => filter(value === 'unread', search)}
              />
            </div>
            <label className="min-w-0 space-y-1.5 font-medium max-sm:w-full">
              <span className="block">Ticker</span>
              <input
                type="search"
                value={search}
                placeholder="Search by ticker"
                maxLength={12}
                autoComplete="off"
                className={`${TEXT_INPUT} ${FOCUS_OUTLINE} font-normal`}
                onChange={(event) => filter(unreadOnly, event.target.value.replaceAll('\0', ''))}
              />
            </label>
          </fieldset>
        }
      >
        <HistoryCard
          title="Target history"
          listLabel="Price alert history"
          context={[
            ticker && 'Ticker contains ' + ticker.toUpperCase(),
            unreadOnly && 'Unread only',
          ]
            .filter(Boolean)
            .join(' · ')}
          state={state}
          dayOf={(item) => item.price_date}
          busy={busy}
          summaryRef={summary}
          notice={notice}
          error={error}
          onRefresh={() => {
            changePage(0)
            reload()
          }}
          onPage={changePage}
          action={
            unreadIds.length > 1 && (
              <Button disabled={busy} onClick={() => markRead(unreadIds)}>
                Mark page as read
              </Button>
            )
          }
          empty={
            ticker ? (
              <p>No price alerts match these filters.</p>
            ) : unreadOnly ? (
              <p>No unread price alerts.</p>
            ) : (
              <>
                <p className="font-medium">No price alerts yet.</p>
                <p className={MUTED_TEXT}>
                  Set a target on your watchlist. New crossings appear here after the daily price
                  refresh.
                </p>
                <Link className={ACTION_BUTTON + ' mt-3'} to={ROUTES.watchlist}>
                  Open watchlist
                </Link>
              </>
            )
          }
        >
          {(item) => <AlertRow item={item} busy={busy} onRead={() => markRead([item.id])} />}
        </HistoryCard>
        {page && page.items.length > 0 && (
          <p className={MUTED_TEXT + ' mt-3'}>
            A new alert appears only after the price moves outside the target and reaches it again.
          </p>
        )}
      </HistoryLayout>
    </>
  )
}
