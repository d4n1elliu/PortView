import { formatCurrency, formatPercent, formatProfit } from '../../lib/format'
import { profitColour } from '../../lib/profit'
import { SUMMARY_BACKGROUND } from '../../lib/styles'

interface Props {
  currency: string
  opening: string | null
  closing: string | null
  holdings: string | null
  cash: string | null
  pnl: string | null
  detail: { label: string; value: string }
  unavailable: string
}

export default function BalanceOverview({
  currency,
  opening,
  closing,
  holdings,
  cash,
  pnl,
  detail,
  unavailable,
}: Props) {
  const money = (amount: string | null) =>
    amount === null ? unavailable : formatCurrency(amount, currency)
  const total = Number(holdings) + Number(cash)
  const invested =
    Number(closing) > 0 &&
    holdings !== null &&
    cash !== null &&
    Number(cash) >= 0 &&
    Number(holdings) >= 0 &&
    total > 0
      ? Number(holdings) / total
      : null

  return (
    <dl className="grid min-w-0 rounded-xl border border-slate-200 bg-white text-sm tabular-nums wrap-anywhere sm:grid-cols-3 lg:grid-cols-[2fr_repeat(3,minmax(0,1fr))] print:grid-cols-4 print:break-inside-avoid">
      <div
        className={
          SUMMARY_BACKGROUND +
          ' flex min-w-0 flex-col justify-center rounded-t-xl p-5 text-slate-200 sm:p-6 sm:col-span-3 lg:col-span-1 lg:rounded-l-xl print:col-span-1 lg:rounded-tr-none print:rounded-none print:bg-none print:p-3 print:text-slate-700'
        }
      >
        <dt className="font-medium">Closing value</dt>
        <dd className="mt-1 text-3xl font-semibold tracking-tight text-white sm:text-4xl print:text-base print:text-slate-950">
          {money(closing)}
        </dd>
        {invested !== null && (
          <dd className="mt-4 space-y-2 text-xs print:hidden">
            <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-teal-300">
              <div className="h-full bg-blue-400" style={{ width: invested * 100 + '%' }} />
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-blue-400" />
                Holdings {formatPercent(invested)}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-teal-300" />
                Cash {formatPercent(1 - invested)}
              </span>
            </div>
          </dd>
        )}
      </div>
      {[
        { label: 'Opening value', value: money(opening), tone: '' },
        {
          label: 'Period P&L',
          value: pnl === null ? unavailable : formatProfit(pnl, currency),
          tone: pnl === null ? '' : profitColour(pnl),
        },
        { ...detail, tone: '' },
      ].map(({ label, value, tone }) => (
        <div
          key={label}
          className="flex min-w-0 flex-wrap items-baseline justify-between gap-1 border-slate-200 px-5 py-3 max-sm:[&:nth-child(n+3)]:border-t sm:flex-col sm:items-start sm:justify-center sm:py-6 sm:[&:nth-child(n+3)]:border-l print:block print:p-3 print:border-l"
        >
          <dt className="font-medium text-slate-600">{label}</dt>
          <dd className={'text-lg font-semibold tracking-tight sm:text-xl print:text-base ' + tone}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
