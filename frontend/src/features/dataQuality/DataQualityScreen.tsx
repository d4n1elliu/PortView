import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'

import type { User } from '../../api/types'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import Select from '../../components/ui/Select'
import { LOCALE } from '../../config'
import { useApiQuery } from '../../hooks/useApiQuery'
import PageHeader from '../../layouts/PageHeader'
import { formatCount, formatDate, formatRange } from '../../lib/format'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import { getDataQuality, type QualityReport } from './api'
import IssueRow from './IssueRow'
import { categories, categoryOf, issueKey, type Category, type Review } from './review'

const PAGE_SIZE = 10

async function loadReport(signal: AbortSignal) {
  const report = await getDataQuality(signal)
  return { report, checkedAt: new Date().toLocaleTimeString(LOCALE) }
}

export default function DataQualityScreen({ user }: { user: User }) {
  const { state: origin } = useLocation()
  const { state, reload, isRefreshing } = useApiQuery(loadReport, { keepPreviousData: true })
  const loading = state.status === 'loading' || isRefreshing
  const data = state.status === 'loaded' ? state.data.report : undefined
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        title="Data quality"
        description="Check cash history, trade quantities and closing prices."
      >
        <Link className={TEXT_LINK + ' mr-2 text-sm'} to={ROUTES.dashboard}>
          Back to dashboard
        </Link>
        <Button variant="secondary" disabled={loading} onClick={reload}>
          {loading ? 'Checking…' : 'Recheck'}
        </Button>
      </PageHeader>
      {state.status === 'loading' && (
        <p role="status" className={MUTED_TEXT}>
          Checking portfolio records…
        </p>
      )}
      {state.status === 'error' && (
        <LoadError message={'Could not check the portfolio. ' + state.message} onRetry={reload} />
      )}
      {data && (
        <div aria-busy={isRefreshing}>
          {origin?.reviewed &&
            !data.issues.some((issue) => issueKey(issue) === origin.reviewed) && (
              <div className="mb-4">
                <Alert variant="success">The item you reviewed is no longer flagged.</Alert>
              </div>
            )}
          <Results data={data} user={user} origin={origin} />
        </div>
      )}
      {state.status === 'loaded' && state.data.report.currencies.length > 0 && (
        <p className={MUTED_TEXT + ' leading-6'}>
          <span role="status">
            {isRefreshing ? 'Checking records…' : 'Last checked at ' + state.data.checkedAt + '.'}
          </span>{' '}
          Recheck uses stored prices and leaves your records unchanged. Check your broker statement
          for missing activity.
        </p>
      )}
    </div>
  )
}

function Results({
  data,
  user,
  origin,
}: {
  data: QualityReport
  user: User
  origin: Partial<Review> | null
}) {
  const [category, setCategory] = useState<Category>(
    origin?.category && categories.includes(origin.category) ? origin.category : 'All',
  )
  const [selected, setCurrency] = useState(origin?.currency ?? '')
  const [offset, setOffset] = useState(origin?.offset ?? 0)
  const range = useRef<HTMLParagraphElement>(null)
  const { issues, currencies, trade_count, open_positions } = data
  const currency = currencies.includes(selected) ? selected : ''
  const scoped = currency ? issues.filter((issue) => issue.currency === currency) : issues
  const visible =
    category === 'All' ? scoped : scoped.filter((issue) => categoryOf(issue) === category)
  const lastPage = Math.max(0, Math.ceil(visible.length / PAGE_SIZE) - 1)
  const start =
    Number.isSafeInteger(offset) && offset > 0
      ? Math.min(Math.floor(offset / PAGE_SIZE), lastPage) * PAGE_SIZE
      : 0
  const page = visible.slice(start, start + PAGE_SIZE)

  if (!currencies.length) {
    return (
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-6 text-sm">
        <h2 className="text-lg font-semibold">No portfolio activity yet</h2>
        <p>Checks start with your first cash entry or trade.</p>
        <Link className={TEXT_LINK + ' inline-block py-2'} to={ROUTES.gettingStarted}>
          Open setup guide
        </Link>
      </div>
    )
  }

  function filter(next: Category, code: string) {
    setCategory(next)
    setCurrency(code)
    setOffset(0)
  }

  return (
    <section
      aria-labelledby="quality-summary"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-1 px-4 py-4 sm:gap-3 sm:px-6 sm:py-5">
        <div>
          <h2 id="quality-summary" className="text-lg font-semibold" aria-live="polite">
            {issues.length
              ? formatCount(issues.length, 'issue', 'issues') + ' to review'
              : 'No issues found in these checks'}
          </h2>
          <p className={MUTED_TEXT + ' mt-1 leading-6'}>
            {formatCount(trade_count, 'trade', 'trades')} ·{' '}
            {formatCount(open_positions, 'open position', 'open positions')} ·{' '}
            {formatCount(currencies.length, 'currency', 'currencies')}
          </p>
        </div>
        <p className={MUTED_TEXT + ' sm:pt-1'}>As of {formatDate(data.as_of)}</p>
      </div>
      {issues.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
            <div
              role="group"
              aria-label="Filter issues"
              className="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto"
            >
              {categories.map((name) => {
                const count =
                  name === 'All'
                    ? scoped.length
                    : scoped.filter((issue) => categoryOf(issue) === name).length
                const active = name === category
                return (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={active}
                    onClick={() => filter(name, currency)}
                    className={
                      'flex min-h-11 flex-col items-center justify-center gap-1 rounded-md px-1 py-1 text-sm font-medium sm:min-h-10 sm:flex-row sm:gap-2 sm:px-3 sm:py-2 ' +
                      (active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-200')
                    }
                  >
                    {name}{' '}
                    <span
                      className={
                        'rounded-full px-1.5 text-xs leading-5 tabular-nums ' +
                        (active ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700')
                      }
                    >
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
            {currencies.length > 1 && (
              <Select
                label="Filter by currency"
                options={currencies}
                allLabel="All currencies"
                value={currency}
                onChange={(code) => filter(category, code)}
              />
            )}
          </div>
          <p
            ref={range}
            tabIndex={-1}
            role="status"
            className={
              visible.length > PAGE_SIZE
                ? MUTED_TEXT + ' px-4 pt-4 focus-visible:-outline-offset-2 sm:px-6'
                : 'sr-only'
            }
          >
            {visible.length > PAGE_SIZE
              ? 'Showing ' + formatRange(start, page.length, visible.length) + ' matching issues'
              : formatCount(visible.length, 'matching issue', 'matching issues')}
          </p>
          {visible.length > 0 ? (
            <>
              <ul className="divide-y divide-slate-200">
                {page.map((issue) => (
                  <IssueRow
                    key={issueKey(issue)}
                    issue={issue}
                    user={user}
                    review={{
                      category,
                      currency,
                      offset: start,
                      fromSetup: origin?.fromSetup === true,
                      reviewed: issueKey(issue),
                    }}
                  />
                ))}
              </ul>
              <Pagination
                total={visible.length}
                offset={start}
                pageSize={PAGE_SIZE}
                onChange={(next) => {
                  setOffset(next)
                  range.current?.focus()
                }}
              />
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3 p-5 text-sm">
              <p>No issues match these filters.</p>
              <button type="button" className={TEXT_LINK} onClick={() => filter('All', '')}>
                Show all issues
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="border-t border-slate-200 bg-emerald-50 px-4 py-4 text-sm leading-6 text-emerald-900 sm:px-6">
          {trade_count
            ? 'No cash shortfalls or oversold positions found. Each trading currency has a recorded deposit. '
            : 'Cash checks passed. Trade checks begin with your first trade. '}
          {open_positions
            ? 'All open positions have current closing prices.'
            : 'No open positions need prices.'}
        </p>
      )}
    </section>
  )
}
