import { useRef, type ReactNode, type RefObject } from 'react'

import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import type { QueryState } from '../../hooks/useApiQuery'
import { parseDate, toIsoDate } from '../../lib/dates'
import { formatCount, formatDate, formatRange } from '../../lib/format'
import { MUTED_TEXT } from '../../lib/styles'

interface Page<T> {
  items: T[]
  limit: number
  offset: number
  total: number
}

interface Props<T> {
  title: string
  listLabel: string
  state: QueryState<Page<T>>
  dayOf: (item: T) => string
  unit?: 'notification' | 'alert'
  context?: string
  today?: string
  datePrefix?: string
  empty: ReactNode
  action?: ReactNode
  notice?: string
  error?: string
  busy?: boolean
  summaryRef?: RefObject<HTMLParagraphElement | null>
  onRefresh: () => void
  onPage: (offset: number) => void
  children: (item: T) => ReactNode
}

export default function HistoryCard<T extends { id: string | number }>({
  title,
  listLabel,
  state,
  dayOf,
  unit = 'alert',
  context,
  today,
  datePrefix,
  empty,
  action,
  notice,
  error,
  busy,
  summaryRef,
  onRefresh,
  onPage,
  children,
}: Props<T>) {
  const localRef = useRef<HTMLParagraphElement>(null)
  const summary = summaryRef ?? localRef
  const page = state.status === 'loaded' ? state.data : null
  const entries = page?.items
    .map((item) => ({ item, day: dayOf(item) }))
    .sort((a, b) => b.day.localeCompare(a.day))
  const previous = today && parseDate(today)
  if (previous) previous.setDate(previous.getDate() - 1)
  const yesterday = previous && toIsoDate(previous)

  function changePage(offset: number) {
    if (busy) return
    onPage(offset)
    summary.current?.focus()
  }

  return (
    <Card
      title={title}
      padded={false}
      aside={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            disabled={busy || state.status === 'loading'}
            onClick={onRefresh}
          >
            Refresh
          </Button>
          {action}
        </div>
      }
    >
      <p
        ref={summary}
        tabIndex={-1}
        role="status"
        className={MUTED_TEXT + ' mx-4 mb-4 scroll-mt-6 wrap-anywhere tabular-nums sm:mx-6'}
      >
        {page ? (
          <>
            <span>
              {page.total > page.limit && page.items.length
                ? formatRange(page.offset, page.items.length, page.total)
                : formatCount(page.total, unit, unit + 's')}
            </span>
            {context && <span> · {context}</span>}
            {notice && <span className="sr-only"> {notice}</span>}
          </>
        ) : state.status === 'loading' ? (
          'Loading history…'
        ) : null}
      </p>
      {state.status === 'error' && (
        <LoadError className="px-4 pb-4 sm:px-6" message={state.message} onRetry={onRefresh} />
      )}
      {error && (
        <div className="px-4 pb-4 sm:px-6">
          <Alert variant="error">{error}</Alert>
        </div>
      )}
      {page && (
        <div aria-busy={busy} className="min-w-0 border-t border-slate-200">
          {entries?.length ? (
            <>
              <ul className="divide-y divide-slate-200" aria-label={listLabel}>
                {entries.map(({ item, day }, index) => {
                  const start = day !== entries[index - 1]?.day
                  return (
                    <li key={item.id}>
                      {start && (
                        <h3 className="flex flex-wrap items-center gap-x-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 sm:px-6">
                          {day === today
                            ? 'Today · '
                            : day === yesterday
                              ? 'Yesterday · '
                              : datePrefix}
                          {day ? <time dateTime={day}>{formatDate(day)}</time> : 'Date unavailable'}
                        </h3>
                      )}
                      {children(item)}
                    </li>
                  )
                })}
              </ul>
              <Pagination
                pageSize={page.limit}
                offset={page.offset}
                total={page.total}
                onChange={changePage}
              />
            </>
          ) : (
            <div className="space-y-2 px-4 py-8 text-center text-sm sm:px-6">
              {page.offset > 0 ? (
                <Button variant="secondary" onClick={() => changePage(0)}>
                  Return to first page
                </Button>
              ) : (
                empty
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
