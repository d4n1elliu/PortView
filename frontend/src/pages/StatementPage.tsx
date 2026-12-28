import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'

import { exportPositions, getStatement } from '../api/statement'
import type { Statement, StatementFilters } from '../api/statement'
import Button from '../components/ui/Button'
import DateInput from '../components/ui/DateInput'
import DownloadButton from '../components/DownloadButton'
import LoadError from '../components/ui/LoadError'
import StatementReport from '../components/StatementReport'
import ReportNavigation from '../features/reports/ReportNavigation'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { parseDate, toIsoDate } from '../lib/dates'
import { can } from '../lib/roles'
import { MUTED_TEXT, TEXT_INPUT } from '../lib/styles'
import { statementFilters } from '../routes'

const BrokerComparison = lazy(() => import('../components/BrokerComparison'))

function ranges(today: string) {
  const first = parseDate(today.slice(0, 8) + '01')
  const end = new Date(first)
  end.setDate(0)
  return [
    { name: 'Month to date', from: toIsoDate(first), to: today },
    { name: 'Last month', from: toIsoDate(end).slice(0, 8) + '01', to: toIsoDate(end) },
    { name: 'Year to date', from: today.slice(0, 4) + '-01-01', to: today },
  ]
}

function StatementView({
  report,
  apply,
}: {
  report: Statement
  apply: (filters: StatementFilters) => void
}) {
  const { state } = useAuth()
  const canExport = can(state.status === 'signedIn' ? state.user : null, 'export_statements')
  const [from, setFrom] = useState(report.date_from)
  const [to, setTo] = useState(report.date_to)
  const [currency, setCurrency] = useState(report.currency)
  const [comparing, setComparing] = useState(false)
  const changed = from !== report.date_from || to !== report.date_to || currency !== report.currency
  const valid = !!from && !!to && from <= to && to <= report.market_date
  return (
    <>
      <section
        aria-label="Statement controls"
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 print:hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Statement periods"
            className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:grow"
          >
            {ranges(report.market_date).map((range) => (
              <Button
                key={range.name}
                variant="secondary"
                aria-pressed={range.from === from && range.to === to}
                className="aria-pressed:border-blue-600 aria-pressed:bg-blue-50 aria-pressed:text-blue-900 max-sm:px-2 max-sm:text-xs"
                onClick={() => {
                  setFrom(range.from)
                  setTo(range.to)
                }}
              >
                {range.name}
              </Button>
            ))}
          </div>
          <Button
            variant="secondary"
            className="max-sm:w-full"
            aria-expanded={comparing && !changed}
            disabled={changed}
            onClick={() => setComparing(!comparing)}
          >
            {comparing && !changed ? 'Close comparison' : 'Compare with broker'}
          </Button>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-4">
          <form
            className="grid w-full min-w-0 grid-cols-1 items-end gap-3 min-[25rem]:grid-cols-2 md:grid-cols-[1fr_1fr_7rem_auto] xl:w-auto xl:grid-cols-[11rem_11rem_7rem_auto]"
            onSubmit={(e) => {
              e.preventDefault()
              if (valid) apply({ date_from: from, date_to: to, currency })
            }}
          >
            <DateInput
              label="From"
              stacked
              value={from}
              max={to || report.market_date}
              onChange={setFrom}
            />
            <DateInput
              label="To"
              stacked
              value={to}
              min={from}
              max={report.market_date}
              onChange={setTo}
            />
            <div className="flex min-w-0 flex-col gap-1 text-sm text-slate-700">
              <label htmlFor="statement-currency">Currency</label>
              <select
                id="statement-currency"
                className={TEXT_INPUT}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {report.currencies.map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </select>
            </div>
            <Button
              type="submit"
              className="sm:min-h-10"
              variant={changed ? 'primary' : 'secondary'}
              disabled={!valid}
            >
              {changed ? 'Apply filters' : 'Refresh statement'}
            </Button>
          </form>
          {!changed && report.has_history && (
            <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>button]:grow max-sm:[&_button]:w-full max-sm:[&>div]:grow">
              {canExport && report.positions.length > 0 && (
                <DownloadButton
                  label="Export positions CSV"
                  fileName={['portview-positions', currency, from, to].join('-') + '.csv'}
                  download={() => exportPositions(report)}
                />
              )}
              <Button onClick={() => window.print()}>Print / Save PDF</Button>
            </div>
          )}
        </div>
      </section>
      {!changed && comparing && (
        <Suspense fallback={<p className={MUTED_TEXT + ' print:hidden'}>Loading comparison…</p>}>
          <BrokerComparison report={report} />
        </Suspense>
      )}
      {changed ? (
        <p role="status" className={MUTED_TEXT}>
          {valid
            ? 'Apply filters to view this statement.'
            : 'Enter a valid date range ending on or before today.'}
        </p>
      ) : !report.has_history ? (
        <p role="status" className={MUTED_TEXT}>
          No {currency} activity has been recorded by the end of this period.
        </p>
      ) : (
        <StatementReport report={report} />
      )}
    </>
  )
}

export default function StatementPage() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => statementFilters(params), [params])
  const load = useCallback((signal: AbortSignal) => getStatement(filters, signal), [filters])
  const { state, reload } = useApiQuery(load)
  return (
    <PageLayout>
      <div className="statement-page space-y-5">
        <ReportNavigation view="statement" />
        <h1 className="hidden text-2xl font-semibold print:block">Portfolio statement</h1>
        {state.status === 'loading' && <p className={MUTED_TEXT}>Loading statement…</p>}
        {state.status === 'error' && (
          <>
            <LoadError message={state.message} onRetry={reload} />
            {filters && (
              <Button variant="secondary" onClick={() => setParams({})}>
                Reset filters
              </Button>
            )}
          </>
        )}
        {state.status === 'loaded' && (
          <StatementView
            key={params.toString()}
            report={state.data}
            apply={(next) => {
              if (
                next.date_from === state.data.date_from &&
                next.date_to === state.data.date_to &&
                next.currency === state.data.currency
              )
                reload()
              else setParams({ ...next })
            }}
          />
        )}
      </div>
    </PageLayout>
  )
}
