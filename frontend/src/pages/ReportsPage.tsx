import { useCallback, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { getReportPreview } from '../api/reports'
import type { ReportFrequency, ReportPreview, ReportSection } from '../api/reports'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import DateInput from '../components/ui/DateInput'
import LoadError from '../components/ui/LoadError'
import Profit from '../components/Profit'
import ReportHistory from '../components/ReportHistory'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { parseDate, toIsoDate } from '../lib/dates'
import { formatCurrency, formatDate } from '../lib/format'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { reportPath, ROUTES } from '../routes'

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
    <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => jump(adjacent(report.date_from, -1))}>
          Previous {unit}
        </Button>
        <Button
          variant="secondary"
          disabled={latest}
          onClick={() => jump(adjacent(report.date_to, 1))}
        >
          Next {unit}
        </Button>
        {!latest && (
          <Button variant="secondary" onClick={() => jump()}>
            Latest
          </Button>
        )}
      </div>
      <form
        className="flex flex-wrap items-center gap-2"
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

function CurrencySummary({ section }: { section: ReportSection }) {
  const money = (amount: string | null) =>
    amount === null ? 'Unavailable' : formatCurrency(amount, section.currency)
  const totals = [
    { label: 'Opening value', value: money(section.opening) },
    { label: 'Closing value', value: money(section.closing) },
    {
      label: 'Period P&L',
      value:
        section.pnl === null ? (
          'Unavailable'
        ) : (
          <Profit amount={section.pnl} currency={section.currency} />
        ),
    },
    { label: 'Net income', value: money(section.income) },
  ]
  const balances = [
    ['Holdings', money(section.holdings)],
    ['Cash', money(section.cash)],
    ['Deposits', money(section.deposits)],
    ['Withdrawals', money(section.withdrawals)],
  ]
  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white print:break-inside-avoid print:overflow-visible">
      <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
        <h3 className="text-lg font-semibold">{section.currency} portfolio</h3>
        {section.warnings.length > 0 && (
          <div className="mt-3">
            <Alert variant="warning">{section.warnings.join(' ')}</Alert>
          </div>
        )}
        <dl className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4 print:grid-cols-4">
          {totals.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className={MUTED_TEXT}>{label}</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums wrap-anywhere sm:text-xl print:text-base">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {section.highlights.map((line) => (
          <p className="mt-3 text-sm text-slate-700" key={line}>
            {line}
          </p>
        ))}
      </div>
      <div className="grid gap-6 px-5 py-5 text-sm text-slate-700 sm:px-6 md:grid-cols-[1fr_1.6fr_1.2fr] print:grid-cols-3">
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
          <Link className={TEXT_LINK + ' text-sm'} to={reportPath(frequency)}>
            View latest report
          </Link>
        )}
      </div>
    )
  const report = state.data
  return (
    <>
      <PeriodControls key={report.date_to} report={report} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold">
            <span className="hidden print:inline">
              PortView · {frequency === 'weekly' ? 'Weekly' : 'Monthly'} report ·{' '}
            </span>
            {formatDate(report.date_from)} – {formatDate(report.date_to)}
          </h2>
          <p className={MUTED_TEXT}>
            This preview uses current records. Corrections can change figures from earlier emails.
            Period P&amp;L includes net income.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="secondary" onClick={reload}>
            Refresh
          </Button>
          {report.sections.length > 0 && (
            <Button onClick={() => window.print()}>Print / Save PDF</Button>
          )}
        </div>
      </div>
      {report.sections.length === 0 && (
        <Alert variant="info">No portfolio activity was recorded by the end of this period.</Alert>
      )}
      {report.sections.map((section) => (
        <CurrencySummary key={section.currency} section={section} />
      ))}
    </>
  )
}

export default function ReportsPage() {
  const [params] = useSearchParams()
  const frequency = params.get('frequency') === 'monthly' ? 'monthly' : 'weekly'
  const history = params.get('view') === 'history'
  const tabs = [
    { label: 'Weekly', to: reportPath('weekly'), active: !history && frequency === 'weekly' },
    { label: 'Monthly', to: reportPath('monthly'), active: !history && frequency === 'monthly' },
    { label: 'Delivery history', to: ROUTES.reports + '?view=history', active: history },
  ]
  return (
    <PageLayout>
      <div className="reports-page space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <h1 className="text-2xl font-semibold">Portfolio reports</h1>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <Link className={TEXT_LINK} to={ROUTES.account}>
              Email preferences
            </Link>
            <Link className={TEXT_LINK} to={ROUTES.dashboard}>
              Back to dashboard
            </Link>
          </div>
        </div>
        <nav
          aria-label="Portfolio reports"
          className="flex flex-wrap gap-x-5 border-b border-slate-200 text-sm font-medium print:hidden"
        >
          {tabs.map(({ label, to, active }) => (
            <Link
              key={label}
              to={to}
              aria-current={active ? 'page' : undefined}
              className={`border-b-2 py-3 ${FOCUS_OUTLINE} ${active ? 'border-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        {history ? <ReportHistory /> : <Preview frequency={frequency} on={params.get('on')} />}
      </div>
    </PageLayout>
  )
}
