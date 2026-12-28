import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'

import type { User } from '../../api/types'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import { LOCALE } from '../../config'
import { useApiQuery } from '../../hooks/useApiQuery'
import PageHeader from '../../layouts/PageHeader'
import { formatCount, formatDate } from '../../lib/format'
import { HEADER_SHORTCUT, MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import { getDataQuality, type QualityReport } from './api'
import IssueQueue from './IssueQueue'
import { CLEAR_FILTERS, issueResults, readView, type View } from './issues'
import QualitySummary from './QualitySummary'
import { issueKey, type Filters } from './review'

async function loadReport(signal: AbortSignal) {
  const report = await getDataQuality(signal)
  return { report, checkedAt: new Date().toLocaleTimeString(LOCALE) }
}

export default function DataQualityScreen({ user }: { user: User }) {
  const { state: origin } = useLocation()
  const { state, reload, isRefreshing } = useApiQuery(loadReport, { keepPreviousData: true })
  const [view, setView] = useState(() => readView(origin))
  const [previous, setPrevious] = useState<Set<string>>()
  const loading = state.status === 'loading' || isRefreshing
  const report = state.status === 'loaded' ? state.data.report : undefined

  return (
    <>
      <PageHeader
        title="Data quality"
        description={
          state.status === 'loaded' ? (
            <span role="status">
              As of {formatDate(state.data.report.as_of)} ·{' '}
              {isRefreshing ? 'Checking records…' : 'Last checked at ' + state.data.checkedAt}
            </span>
          ) : (
            'Check cash history, trade quantities and closing prices.'
          )
        }
      >
        <Link className={HEADER_SHORTCUT} to={ROUTES.dashboard}>
          <span aria-hidden="true">←</span> Back to dashboard
        </Link>
        <Button
          className="inline-flex items-center justify-center gap-2 max-sm:grow"
          disabled={loading || !report}
          onClick={() => {
            setPrevious(new Set(report?.issues.map(issueKey)))
            reload()
          }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 11a8 8 0 1 0-2.3 6.7M20 5v6h-6" />
          </svg>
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
      {report && (
        <div aria-busy={isRefreshing} className="min-w-0 space-y-5 sm:space-y-6">
          <Results
            report={report}
            user={user}
            view={view}
            onChange={setView}
            previous={isRefreshing ? undefined : previous}
          />
        </div>
      )}
    </>
  )
}

interface Props {
  report: QualityReport
  user: User
  view: View
  onChange: (view: View) => void
  previous?: Set<string>
}

function Results({ report, user, view, onChange, previous }: Props) {
  const feedback = useRef<HTMLDivElement>(null)
  const results = issueResults(report, view)
  const { reviewed } = view
  const remaining = reviewed && report.issues.some((issue) => issueKey(issue) === reviewed)

  useLayoutEffect(() => {
    if (!view.reviewed) return
    const target =
      (view.secondary && document.getElementById('secondary-' + view.reviewed)) ||
      document.getElementById('review-' + view.reviewed) ||
      feedback.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'center' })
  }, [view])

  function update(changes: Partial<Filters>) {
    onChange({ ...view, reviewed: undefined, secondary: false, offset: 0, ...changes })
  }

  return (
    <>
      {reviewed ? (
        <div ref={feedback} tabIndex={-1}>
          {remaining ? (
            <Alert variant="info">
              The item you reviewed is still flagged.{' '}
              {!results.includesReviewed && (
                <button
                  type="button"
                  className={TEXT_LINK}
                  onClick={() => onChange({ ...view, ...CLEAR_FILTERS })}
                >
                  Clear filters to see it
                </button>
              )}
            </Alert>
          ) : (
            <Alert variant="success">The item you reviewed is no longer flagged.</Alert>
          )}
        </div>
      ) : (
        previous && <CheckChanges report={report} previous={previous} />
      )}
      {!report.currencies.length ? (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-6 text-sm">
          <h2 className="text-lg font-semibold">No portfolio activity yet</h2>
          <p>Checks start with your first cash entry or trade.</p>
          <Link className={TEXT_LINK + ' inline-block py-2'} to={ROUTES.gettingStarted}>
            Open setup guide
          </Link>
        </div>
      ) : (
        <>
          <QualitySummary
            report={report}
            totals={results.totals}
            priority={view.priority}
            onChange={(priority) => update({ priority })}
          />
          {report.issues.length > 0 && (
            <IssueQueue
              user={user}
              currencies={report.currencies}
              view={view}
              results={results}
              update={update}
            />
          )}
          <p className={MUTED_TEXT + ' leading-6'}>
            Recheck uses stored prices and leaves your records unchanged. Compare your broker
            statement with PortView to spot missing activity.
          </p>
        </>
      )}
    </>
  )
}

function CheckChanges({ report, previous }: { report: QualityReport; previous: Set<string> }) {
  const added = report.issues.filter((issue) => !previous.has(issueKey(issue))).length
  const cleared = previous.size + added - report.issues.length
  return (
    <Alert variant={cleared && !added ? 'success' : 'info'}>
      {cleared || added
        ? formatCount(cleared, 'issue', 'issues') + ' cleared · ' + added + ' new'
        : 'No issues opened or cleared since the last check.'}
    </Alert>
  )
}
