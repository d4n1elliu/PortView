import { lazy, Suspense, useCallback, useState } from 'react'
import { Link } from 'react-router'

import { exportPositions, getStatement } from '../api/statement'
import type { Statement, StatementFilters } from '../api/statement'
import Button from '../components/ui/Button'
import DateInput from '../components/ui/DateInput'
import DownloadButton from '../components/DownloadButton'
import LoadError from '../components/ui/LoadError'
import StatementReport from '../components/StatementReport'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { parseDate, toIsoDate } from '../lib/dates'
import { can } from '../lib/roles'
import { MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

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
      <div className="space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Statement periods" className="flex flex-wrap gap-2">
            {ranges(report.market_date).map((range) => (
              <Button
                key={range.name}
                variant="secondary"
                aria-pressed={range.from === from && range.to === to}
                className="aria-pressed:border-slate-900 aria-pressed:bg-slate-100"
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
            aria-expanded={comparing && !changed}
            disabled={changed}
            onClick={() => setComparing(!comparing)}
          >
            {comparing && !changed ? 'Close comparison' : 'Compare with broker'}
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form
            className="flex flex-wrap items-center gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (valid) apply({ date_from: from, date_to: to, currency })
            }}
          >
            <DateInput
              label="From"
              value={from}
              max={to || report.market_date}
              onChange={setFrom}
            />
            <DateInput label="To" value={to} min={from} max={report.market_date} onChange={setTo} />
            <div className="flex items-center gap-2 text-sm text-slate-600">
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
            <Button type="submit" variant={changed ? 'primary' : 'secondary'} disabled={!valid}>
              {changed ? 'Apply filters' : 'Refresh statement'}
            </Button>
          </form>
          {!changed && report.has_history && (
            <div className="flex flex-wrap items-center gap-2">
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
      </div>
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
  const [filters, setFilters] = useState<StatementFilters>()
  const load = useCallback((signal: AbortSignal) => getStatement(filters, signal), [filters])
  const { state, reload } = useApiQuery(load)
  return (
    <PageLayout>
      <div className="statement-page space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <h1 className="text-2xl font-semibold">Portfolio statement</h1>
          <Link to={ROUTES.dashboard} className={TEXT_LINK + ' text-sm'}>
            Back to dashboard
          </Link>
        </div>
        {state.status === 'loading' && <p className={MUTED_TEXT}>Loading statement…</p>}
        {state.status === 'error' && (
          <>
            <LoadError message={state.message} onRetry={reload} />
            {filters && (
              <Button variant="secondary" onClick={() => setFilters(undefined)}>
                Reset filters
              </Button>
            )}
          </>
        )}
        {state.status === 'loaded' && <StatementView report={state.data} apply={setFilters} />}
      </div>
    </PageLayout>
  )
}
