import LoadError from '../../components/ui/LoadError'
import { formatCurrency, formatDate, formatProfit, formatSignedPercent } from '../../lib/format'
import { profitColour } from '../../lib/profit'
import { MUTED_TEXT } from '../../lib/styles'
import type { IncomeComparison, IncomeReport } from './api'
import IncomeSources from './IncomeSources'
import MonthlyIncome from './MonthlyIncome'
import type { Income } from './useIncome'

interface Props {
  income: Income
  onShowPayments: (ticker: string) => void
}

function Comparison({
  report,
  comparison,
}: {
  report: IncomeReport
  comparison: IncomeComparison
}) {
  const { currency, total, previous_total, change, change_fraction, dividends, distributions } =
    comparison
  return (
    <section
      aria-label="Income comparison"
      className="grid min-w-0 overflow-hidden rounded-xl bg-white tabular-nums wrap-anywhere shadow-sm ring-1 ring-slate-200 lg:grid-cols-[5fr_7fr]"
    >
      <div className="bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 px-5 py-4 text-sm text-slate-200 sm:px-7 sm:py-5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h2 className="font-medium">Net income ({currency})</h2>
          <p className="text-xs text-slate-300">1 Jan – {formatDate(report.as_of)}</p>
        </div>
        <p className="mt-1 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          {formatCurrency(total, currency)}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-white/20 pt-3">
          <div>
            <dt>Dividends</dt>
            <dd className="mt-0.5 text-base font-semibold text-white sm:text-lg">
              {formatCurrency(dividends, currency)}
            </dd>
          </div>
          <div>
            <dt>Distributions</dt>
            <dd className="mt-0.5 text-base font-semibold text-white sm:text-lg">
              {formatCurrency(distributions, currency)}
            </dd>
          </div>
        </dl>
      </div>
      <dl className="grid grid-cols-2 items-center self-center divide-x divide-slate-200 px-4 py-5 text-sm text-slate-600 sm:px-7">
        <div className="pr-3 sm:pr-6">
          <dt>Prior period</dt>
          <dd className="my-1 text-lg font-semibold tracking-tight text-slate-900 sm:text-2xl">
            {formatCurrency(previous_total, currency)}
          </dd>
          <dd className="text-xs sm:text-sm">1 Jan – {formatDate(report.previous_as_of)}</dd>
        </div>
        <div className="pl-3 sm:pl-6">
          <dt>Year-on-year change</dt>
          <dd
            className={
              'my-1 text-lg font-semibold tracking-tight sm:text-2xl ' + profitColour(change)
            }
          >
            {formatProfit(change, currency)}
          </dd>
          <dd
            className={
              'text-xs sm:text-sm ' + (change_fraction === null ? '' : profitColour(change))
            }
          >
            {change_fraction === null
              ? 'No recorded income in the prior period'
              : formatSignedPercent(Number(change_fraction))}
          </dd>
        </div>
      </dl>
    </section>
  )
}

export default function IncomeAnalytics({ income, onShowPayments }: Props) {
  const { report, comparison, error, reload, isRefreshing } = income
  return (
    <>
      {error && <LoadError message={error} onRetry={reload} />}
      {!error && (!report || isRefreshing) && (
        <p role="status" className={MUTED_TEXT}>
          Loading income…
        </p>
      )}
      {report &&
        !isRefreshing &&
        (comparison ? (
          <>
            <Comparison report={report} comparison={comparison} />
            <MonthlyIncome report={report} comparison={comparison} />
            {comparison.holdings.length > 0 ? (
              <IncomeSources
                comparison={comparison}
                asOf={report.as_of}
                onShowPayments={onShowPayments}
              />
            ) : (
              <p className={MUTED_TEXT}>
                No {comparison.currency} payments recorded from 1 Jan through{' '}
                {formatDate(report.as_of)}.
              </p>
            )}
          </>
        ) : (
          <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-600">
            No payments recorded for these dates in either year. Try another year or ticker, or
            check Payments.
          </p>
        ))}
    </>
  )
}
