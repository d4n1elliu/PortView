import { useCallback, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { getReportPreview } from '../api/reports'
import type { ReportFrequency, ReportPreview, ReportSection } from '../api/reports'
import ActionIcon from '../components/ui/ActionIcon'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import DateInput from '../components/ui/DateInput'
import LoadError from '../components/ui/LoadError'
import ReportHistory from '../components/ReportHistory'
import BalanceOverview from '../features/reports/BalanceOverview'
import ReportNavigation from '../features/reports/ReportNavigation'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { parseDate, toIsoDate } from '../lib/dates'
import { formatCurrency, formatDate } from '../lib/format'
import { ACTION_BUTTON, HEADER_LINK, MUTED_TEXT } from '../lib/styles'
import { reportPath, statementPath } from '../routes'

function adjacent(day: string, step: -1 | 1) {
  const date = parseDate(day)
  date.setDate(date.getDate() + step)
  return toIsoDate(date)
}

function PeriodControls({ report }: { report: ReportPreview }) {
  const navigate = useNavigate()
  const [day, setDay] = useState(report.date_to)
  const latest = report.date_to === report.latest_end
  const unit = report.frequency === 'weekly' ? 'week' : 'month'
  const jump = (on?: string) => navigate(reportPath(report.frequency, on))
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 print:hidden sm:items-center">
      <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:grow max-sm:[&>button]:px-2">
        <Button variant="secondary" onClick={() => jump(adjacent(report.date_from, -1))}>
          <span>
            Previous <span className="max-sm:sr-only">{unit}</span>
          </span>
        </Button>
        <Button
          variant="secondary"
          disabled={latest}
          onClick={() => jump(adjacent(report.date_to, 1))}
        >
          <span>
            Next <span className="max-sm:sr-only">{unit}</span>
          </span>
        </Button>
        {!latest && (
          <Button variant="secondary" onClick={() => jump()}>
            Latest
          </Button>
        )}
      </div>
      <form
        className="flex min-w-0 items-end gap-2 max-sm:w-full sm:items-center"
        onSubmit={(event) => {
          event.preventDefault()
          if (day && day <= report.latest_end) jump(day)
        }}
      >
        <DateInput
          label={unit === 'week' ? 'Week containing' : 'Month containing'}
          value={day}
          max={report.latest_end}
          onChange={setDay}
        />
        <Button
          type="submit"
          className="shrink-0"
          variant="secondary"
          disabled={
            !day || day > report.latest_end || (day >= report.date_from && day <= report.date_to)
          }
        >
          Go
        </Button>
      </form>
    </div>
  )
}

function CurrencySummary({ section, report }: { section: ReportSection; report: ReportPreview }) {
  const money = (amount: string | null) =>
    amount === null ? 'Unavailable' : formatCurrency(amount, section.currency)
  const balances = [
    ['Holdings', money(section.holdings)],
    ['Cash', money(section.cash)],
    ['Deposits', money(section.deposits)],
    ['Withdrawals', money(section.withdrawals)],
  ]
  return (
    <section
      aria-label={section.currency + ' portfolio'}
      className="rounded-xl border border-slate-200 bg-white text-sm wrap-anywhere shadow-sm print:break-inside-avoid print:shadow-none"
    >
      <div className="space-y-4 p-4 sm:p-6 print:p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold">{section.currency} portfolio</h3>
          <Link
            to={statementPath({ ...report, currency: section.currency })}
            className={HEADER_LINK + ' print:hidden'}
          >
            View {section.currency} statement <ActionIcon name="right" />
          </Link>
        </div>
        {section.warnings.length > 0 && (
          <Alert variant="warning">{section.warnings.join(' ')}</Alert>
        )}
        <BalanceOverview
          {...section}
          detail={{ label: 'Net income', value: money(section.income) }}
          unavailable="Unavailable"
        />
        {section.highlights.map((line) => (
          <p className="border-l-2 border-blue-500 pl-3 leading-relaxed text-slate-700" key={line}>
            {line}
          </p>
        ))}
      </div>
      <div className="grid gap-5 border-t border-slate-200 p-4 leading-relaxed text-slate-700 sm:p-6 lg:grid-cols-[1fr_1.6fr_1.2fr] lg:gap-8 print:grid-cols-3 print:p-3">
        <div>
          <h4 className="mb-2 font-semibold text-slate-900">Balances and transfers</h4>
          <dl className="space-y-2">
            {balances.map(([label, value]) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-2">
                <dt>{label}</dt>
                <dd className="font-medium tabular-nums wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="space-y-2">
          <h4 className="font-semibold text-slate-900">Performance and risk</h4>
          {section.performance.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {!section.performance.length && (
            <p>
              {section.pnl === null
                ? 'Insufficient data for this period.'
                : 'No return or drawdown to show.'}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <h4 className="font-semibold text-slate-900">Allocation checks</h4>
          {!section.allocation.length && <p>No allocation checks for this period.</p>}
          {section.allocation.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
    </section>
  )
}

function Preview({ frequency, on }: { frequency: ReportFrequency; on: string | null }) {
  const load = useCallback(
    (signal: AbortSignal) => getReportPreview(frequency, on, signal),
    [frequency, on],
  )
  const { state, reload } = useApiQuery(load)
  if (state.status === 'loading')
    return (
      <p role="status" className={MUTED_TEXT}>
        Loading report…
      </p>
    )
  if (state.status === 'error')
    return (
      <div className="space-y-3">
        <LoadError message={state.message} onRetry={reload} />
        {on && (
          <Link className={ACTION_BUTTON} to={reportPath(frequency)}>
            View latest report
          </Link>
        )}
      </div>
    )
  const report = state.data
  return (
    <>
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 print:border-0 print:p-0">
        <PeriodControls key={report.date_to} report={report} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 print:border-0 print:pt-0">
          <div className="min-w-0 flex-1 basis-96 space-y-1">
            <h2 className="text-xl font-semibold">
              <span className="hidden print:inline">
                PortView · {frequency === 'weekly' ? 'Weekly' : 'Monthly'} report ·{' '}
              </span>
              {formatDate(report.date_from)} – {formatDate(report.date_to)}
            </h2>
          </div>
          <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:grow print:hidden">
            <Button variant="secondary" onClick={reload}>
              Refresh
            </Button>
            {report.sections.length > 0 && (
              <Button onClick={() => window.print()}>Print / Save PDF</Button>
            )}
          </div>
        </div>
      </div>
      {report.sections.length === 0 && (
        <Alert variant="info">No portfolio activity was recorded by the end of this period.</Alert>
      )}
      {report.sections.map((section) => (
        <CurrencySummary key={section.currency} section={section} report={report} />
      ))}
      <p className={MUTED_TEXT}>
        This preview uses current records. Corrections can change figures from earlier emails.
        Period P&amp;L includes net income.
      </p>
    </>
  )
}

export default function ReportsPage() {
  const [params] = useSearchParams()
  const frequency = params.get('frequency') === 'monthly' ? 'monthly' : 'weekly'
  const history = params.get('view') === 'history'
  return (
    <PageLayout>
      <div className="reports-page space-y-5">
        <ReportNavigation view={history ? 'history' : frequency} />
        <h1 className="hidden print:block text-2xl font-semibold">
          {history ? 'Report delivery history' : 'Portfolio reports'}
        </h1>
        {history ? <ReportHistory /> : <Preview frequency={frequency} on={params.get('on')} />}
      </div>
    </PageLayout>
  )
}
