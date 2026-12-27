import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { messageFrom } from '../../api/client'
import TickerLink from '../../components/TickerLink'
import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatCount, formatCurrency, formatDate, formatRange } from '../../lib/format'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { PRICE_ALERT_SETTINGS, ROUTES } from '../../routes'
import { useNotifications } from '../notifications/useNotifications'
import { listPriceAlerts, markAlertsRead } from './api'
import type { PriceAlert } from './api'

const PAGE_SIZE = 10

function AlertRow({ item, onRead }: { item: PriceAlert; onRead: () => void }) {
  const { ticker, price_date, currency, target } = item
  const day = formatDate(price_date)
  return (
    <li className="grid items-center gap-3 px-5 py-4 text-sm sm:px-6 md:grid-cols-[1fr_1fr_1fr_9rem]">
      <div>
        <div className="flex flex-wrap items-center gap-2 text-base">
          <TickerLink ticker={ticker} />
          {!item.is_read && <Badge tone="positive">Unread</Badge>}
        </div>
        <time dateTime={price_date} className={MUTED_TEXT}>
          {day}
        </time>
      </div>
      <div className="grid grid-cols-2 gap-3 tabular-nums md:col-span-2">
        <div className="wrap-anywhere">
          <p className={MUTED_TEXT}>Close ({currency})</p>
          <p className="font-medium">{formatCurrency(item.close, currency, 6)}</p>
        </div>
        <div className="wrap-anywhere">
          <p className={MUTED_TEXT}>
            {target.direction === 'at_or_above' ? 'At or above' : 'At or below'}
          </p>
          <p className="font-medium">{formatCurrency(target.price, currency, 6)}</p>
        </div>
      </div>
      <div className="md:text-right">
        {item.is_read ? (
          <Badge tone="neutral">Read</Badge>
        ) : (
          <Button
            variant="secondary"
            aria-label={'Mark as read for ' + ticker + ' on ' + day}
            onClick={onRead}
          >
            Mark as read
          </Button>
        )}
      </div>
    </li>
  )
}

export default function PriceAlertsScreen() {
  const notifications = useNotifications()
  const [params, setParams] = useSearchParams()
  const unreadOnly = params.get('unread') === '1'
  const [offset, setOffset] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(
    (signal: AbortSignal) => listPriceAlerts(unreadOnly, PAGE_SIZE, offset, signal),
    [unreadOnly, offset],
  )
  const { state, reload } = useApiQuery(load)
  const page = state.status === 'loaded' ? state.data : null
  const unreadIds = page?.items.filter((item) => !item.is_read).map((item) => item.id) ?? []

  function filter(unread: boolean) {
    setOffset(0)
    setError('')
    setParams(unread ? { unread: '1' } : {}, { replace: true })
  }

  async function markRead(ids: number[]) {
    if (saving || !page) return
    setError('')
    setSaving(true)
    try {
      await markAlertsRead(ids)
      notifications?.refresh()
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Price alerts</h1>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link className={TEXT_LINK} to={PRICE_ALERT_SETTINGS}>
            Email preferences
          </Link>
          <Link className={TEXT_LINK} to={ROUTES.watchlist}>
            Back to watchlist
          </Link>
        </div>
      </div>
      <Card
        title="Target history"
        padded={false}
        aside={
          <Button
            variant="secondary"
            disabled={saving || state.status === 'loading'}
            onClick={() => {
              setError('')
              setOffset(0)
              reload()
            }}
          >
            Refresh
          </Button>
        }
      >
        <p className={MUTED_TEXT + ' px-6 pb-4'}>
          Each alert shows the daily close and target at the time. A new alert appears only after
          the price moves outside the target and reaches it again.
        </p>
        {state.status === 'loading' && (
          <p className={MUTED_TEXT + ' px-6 pb-6'}>Loading price alerts…</p>
        )}
        {state.status === 'error' && (
          <LoadError className="px-6 pb-6" message={state.message} onRetry={reload} />
        )}
        {page && (
          <fieldset className="min-w-0" disabled={saving} aria-busy={saving}>
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-4">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter alerts">
                <Button
                  variant={unreadOnly ? 'secondary' : 'primary'}
                  aria-pressed={!unreadOnly}
                  onClick={() => filter(false)}
                >
                  All alerts
                </Button>
                <Button
                  variant={unreadOnly ? 'primary' : 'secondary'}
                  aria-pressed={unreadOnly}
                  onClick={() => filter(true)}
                >
                  Unread ({page.unread})
                </Button>
              </div>
              {unreadIds.length > 1 && (
                <Button variant="secondary" onClick={() => markRead(unreadIds)}>
                  Mark page as read
                </Button>
              )}
            </div>
            {error && (
              <div className="px-6 pb-4">
                <Alert variant="error">{error}</Alert>
              </div>
            )}
            {page.items.length === 0 ? (
              <div className="space-y-2 border-t border-slate-200 px-6 py-6 text-sm">
                {offset > 0 ? (
                  <Button variant="secondary" onClick={() => setOffset(0)}>
                    Return to first page
                  </Button>
                ) : unreadOnly ? (
                  <p>No unread price alerts.</p>
                ) : (
                  <>
                    <p className="font-medium">No price alerts yet.</p>
                    <p className={MUTED_TEXT}>
                      Set a target on your{' '}
                      <Link className={TEXT_LINK} to={ROUTES.watchlist}>
                        watchlist
                      </Link>
                      . New crossings appear here after the daily price refresh.
                    </p>
                  </>
                )}
              </div>
            ) : (
              <>
                <p className={MUTED_TEXT + ' px-6 pb-3'}>
                  {page.total > PAGE_SIZE
                    ? formatRange(offset, page.items.length, page.total)
                    : formatCount(page.total, 'alert', 'alerts')}
                </p>
                <ul
                  className="divide-y divide-slate-200 border-t border-slate-200"
                  aria-label="Price alert history"
                >
                  {page.items.map((item) => (
                    <AlertRow key={item.id} item={item} onRead={() => markRead([item.id])} />
                  ))}
                </ul>
                <Pagination
                  pageSize={PAGE_SIZE}
                  offset={offset}
                  total={page.total}
                  onChange={(next) => {
                    setError('')
                    setOffset(next)
                  }}
                />
              </>
            )}
          </fieldset>
        )}
      </Card>
    </>
  )
}
