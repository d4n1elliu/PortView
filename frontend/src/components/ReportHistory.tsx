import { useCallback } from 'react'
import { Link, useSearchParams } from 'react-router'

import { getReportHistory } from '../api/reports'
import type { ReportDelivery } from '../api/reports'
import { LOCALE } from '../config'
import { useApiQuery } from '../hooks/useApiQuery'
import { formatCount, formatDate, formatRange } from '../lib/format'
import { MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { reportPath, ROUTES } from '../routes'
import Badge from './ui/Badge'
import type { BadgeTone } from './ui/Badge'
import Button from './ui/Button'
import Card from './ui/Card'
import LoadError from './ui/LoadError'
import Pagination from './ui/Pagination'

const PAGE_SIZE = 10
const outcomes: Record<ReportDelivery['status'], { tone: BadgeTone; label: string }> = {
  sent: { tone: 'positive', label: 'Sent' },
  retrying: { tone: 'warning', label: 'Retry scheduled' },
  failed: { tone: 'negative', label: 'Sending failed' },
  cancelled: { tone: 'neutral', label: 'Cancelled' },
  expired: { tone: 'warning', label: 'Delivery window expired' },
  empty: { tone: 'neutral', label: 'Skipped · No activity' },
  invalid: { tone: 'negative', label: 'Report generation failed' },
}

export default function ReportHistory() {
  const [params, setParams] = useSearchParams()
  const requested = Number(params.get('offset'))
  const offset = Number.isSafeInteger(requested) && requested > 0 ? requested : 0
  const load = useCallback(
    (signal: AbortSignal) => getReportHistory(PAGE_SIZE, offset, signal),
    [offset],
  )
  const { state, reload } = useApiQuery(load)
  const page = state.status === 'loaded' ? state.data : null
  const dates = new Intl.DateTimeFormat(LOCALE, {
    timeZone: page?.timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const go = (next: number) => setParams({ view: 'history', offset: String(next) })

  return (
    <Card
      title="Your report emails"
      padded={false}
      aside={
        <Button variant="secondary" onClick={reload} disabled={state.status === 'loading'}>
          Refresh
        </Button>
      }
    >
      {state.status === 'loading' && (
        <p role="status" className={MUTED_TEXT + ' px-6 pb-6'}>
          Loading delivery history…
        </p>
      )}
      {state.status === 'error' && (
        <LoadError className="px-6 pb-6" message={state.message} onRetry={reload} />
      )}
      {page && (
        <>
          <p className={MUTED_TEXT + ' px-6 pb-4'}>
            Sent means the mail server accepted the email. Times use {page.timezone}. Open a period
            to see the latest figures.
          </p>
          {page.items.length === 0 ? (
            <div className="border-t border-slate-200 p-6 text-sm">
              {offset > 0 ? (
                <Button variant="secondary" onClick={() => go(0)}>
                  Return to first page
                </Button>
              ) : (
                <p>
                  No deliveries recorded yet. Check your{' '}
                  <Link to={ROUTES.account} className={TEXT_LINK}>
                    report schedules
                  </Link>{' '}
                  in Account.
                </p>
              )}
            </div>
          ) : (
            <>
              {page.total > page.limit && (
                <p className={MUTED_TEXT + ' px-6 pb-3'}>
                  {formatRange(page.offset, page.items.length, page.total)} reports
                </p>
              )}
              <ul className="divide-y divide-slate-100 border-t border-slate-200">
                {page.items.map((item) => {
                  const outcome = outcomes[item.status]
                  const period = formatDate(item.date_from) + ' – ' + formatDate(item.date_to)
                  const label = item.frequency === 'weekly' ? 'Weekly' : 'Monthly'
                  return (
                    <li
                      key={item.frequency + item.date_to}
                      className="grid items-center gap-3 px-6 py-4 text-sm sm:grid-cols-2 lg:grid-cols-[1.4fr_1.15fr_1fr_auto]"
                    >
                      <div className="space-y-1">
                        <p className="font-medium">{label} report</p>
                        <p className={MUTED_TEXT}>{period}</p>
                      </div>
                      <div className="space-y-1">
                        <Badge tone={outcome.tone}>{outcome.label}</Badge>
                        <p className={MUTED_TEXT}>
                          {formatCount(item.attempts, 'send attempt', 'send attempts')}
                        </p>
                      </div>
                      <div>
                        <p className={MUTED_TEXT}>
                          {item.next_retry_at ? 'Next retry' : 'Updated'}
                        </p>
                        <time dateTime={item.next_retry_at ?? item.updated_at}>
                          {dates.format(new Date(item.next_retry_at ?? item.updated_at))}
                        </time>
                      </div>
                      <Link
                        className={TEXT_LINK}
                        aria-label={`View period for ${label.toLowerCase()} report, ${period}`}
                        to={reportPath(item.frequency, item.date_to)}
                      >
                        View period
                      </Link>
                    </li>
                  )
                })}
              </ul>
              <Pagination
                offset={page.offset}
                pageSize={page.limit}
                total={page.total}
                onChange={go}
              />
            </>
          )}
        </>
      )}
    </Card>
  )
}
