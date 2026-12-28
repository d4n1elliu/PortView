import { useCallback } from 'react'
import { Link, useSearchParams } from 'react-router'

import { getReportHistory } from '../api/reports'
import { LOCALE } from '../config'
import { useApiQuery } from '../hooks/useApiQuery'
import { formatCount, formatDate, formatRange } from '../lib/format'
import { reportOutcomes } from '../lib/reportOutcomes'
import { ACTION_BUTTON, MUTED_TEXT } from '../lib/styles'
import { reportPath, REPORT_SETTINGS } from '../routes'
import Badge from './ui/Badge'
import Button from './ui/Button'
import Card from './ui/Card'
import LoadError from './ui/LoadError'
import Pagination from './ui/Pagination'

const PAGE_SIZE = 10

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
        <p role="status" className={MUTED_TEXT + ' px-4 sm:px-6 pb-6'}>
          Loading delivery history…
        </p>
      )}
      {state.status === 'error' && (
        <LoadError className="px-6 pb-6" message={state.message} onRetry={reload} />
      )}
      {page && (
        <>
          <p className={MUTED_TEXT + ' px-4 sm:px-6 pb-4'}>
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
                <div className="flex flex-wrap items-center gap-2">
                  <p>No deliveries recorded yet.</p>
                  <Link to={REPORT_SETTINGS} className={ACTION_BUTTON}>
                    Report schedules
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <>
              {page.total > page.limit && (
                <p className={MUTED_TEXT + ' px-4 sm:px-6 pb-3'}>
                  {formatRange(page.offset, page.items.length, page.total)} reports
                </p>
              )}
              <ul className="divide-y divide-slate-100 border-t border-slate-200">
                {page.items.map((item) => {
                  const outcome = reportOutcomes[item.status]
                  const period = formatDate(item.date_from) + ' – ' + formatDate(item.date_to)
                  const label = item.frequency === 'weekly' ? 'Weekly' : 'Monthly'
                  return (
                    <li
                      key={item.frequency + item.date_to}
                      className="grid min-w-0 items-center gap-3 px-4 py-5 text-sm wrap-anywhere hover:bg-slate-50 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.4fr_1.15fr_1fr_auto]"
                    >
                      <div className="space-y-1">
                        <p className="font-semibold">{label} report</p>
                        <p className={MUTED_TEXT}>{period}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-start">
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
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 font-medium hover:bg-slate-100 sm:justify-self-start"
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
