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
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [comparing, setComparing] = useState(false)
  const changed = from !== report.date_from || to !== report.date_to || currency !== report.currency
  const valid = !!from && !!to && from <= to && to <= report.market_date
  return (
    <>
      <section
        aria-label="Statement controls"
        className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-3 md:grid-cols-[1fr_auto] md:items-end md:gap-4 md:p-5 print:hidden"
      >
        <Button
          variant="secondary"
          className="flex items-center justify-center gap-1 max-md:px-2 max-sm:text-xs md:hidden"
          aria-expanded={filtersOpen}
          aria-controls="statement-filters"
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          Period &amp; currency
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className={'size-4 shrink-0' + (filtersOpen ? ' rotate-180' : '')}
            stroke="currentColor"
            strokeWidth="1.5"
            fill="none"
          >
            <path d="m4 6 4 4 4-4" />
          </svg>
        </Button>
        <div
          id="statement-filters"
          className={
            'col-span-2 max-md:space-y-3 md:contents' + (filtersOpen ? '' : ' max-md:hidden')
          }
        >
          <div
            role="group"
            aria-label="Statement periods"
            className="flex flex-wrap gap-2 max-md:[&>button]:grow"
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

          <form
            className="grid min-w-0 grid-cols-1 items-end gap-3 min-[25rem]:grid-cols-2 md:col-span-2 md:grid-cols-[1fr_1fr_7rem_auto] md:border-t md:border-slate-200 md:pt-4 xl:col-span-1 xl:grid-cols-[11rem_11rem_7rem_auto] xl:justify-start xl:border-0 xl:pt-0"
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
        </div>
        <Button
          variant="secondary"
          className="col-start-2 row-start-1 max-md:px-2 max-sm:text-xs md:justify-self-end"
          aria-expanded={comparing && !changed}
          disabled={changed}
          onClick={() => setComparing(!comparing)}
        >
          {comparing && !changed ? 'Close comparison' : 'Compare with broker'}
        </Button>
        {!changed && report.has_history && (
          <div className="col-span-2 grid gap-2 min-[22rem]:grid-cols-2 max-md:[&>div]:flex-col max-md:[&>:only-child]:col-span-full max-md:[&_button]:w-full max-md:[&_button]:px-2 max-sm:[&_button]:text-xs md:flex md:items-center md:justify-end xl:col-span-1">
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
      </section>
      {!changed && comparing && (
        <Suspense fallback={<p className={MUTED_TEXT + ' print:hidden'}>Loading comparison…</p>}>
          <BrokerComparison report={report} canExport={canExport} />
        </Suspense>
      )}
      {changed ? (
        <p role="status" className={MUTED_TEXT}>
          {!filtersOpen && (
            <span className="md:hidden">Open Period &amp; currency to review your changes. </span>
          )}
          {valid
            ? 'Apply filters to view this statement.'
            : 'Enter a valid date range ending on or before today.'}
        </p>
      ) : !report.has_history ? (
        <p role="status" className={MUTED_TEXT}>
          No {currency} activity has been recorded by the end of this period.
        </p>
      ) : (
        <StatementReport report={report} canExport={canExport} />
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
      <div className="statement-page @container/statement space-y-5">
        <ReportNavigation view="statement" />
        <h1 className="hidden text-2xl font-semibold print:block">Portfolio statement</h1>
        {state.status === 'loading' && (
          <p role="status" className={MUTED_TEXT}>
            Loading statement…
          </p>
        )}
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
