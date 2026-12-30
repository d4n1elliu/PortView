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
    <div className="@container/overview">
      <dl className="grid min-w-0 rounded-xl border border-slate-200 bg-white text-sm tabular-nums wrap-anywhere @xl/overview:grid-cols-3 @5xl/overview:grid-cols-[2fr_repeat(3,minmax(0,1fr))] print:grid-cols-4 print:break-inside-avoid">
        <div
          className={
            SUMMARY_BACKGROUND +
            ' @container col-span-full flex min-w-0 flex-col justify-center rounded-t-xl p-3 text-slate-200 @max-[12rem]/overview:px-2 @sm/overview:p-5 @5xl/overview:col-span-1 @5xl/overview:rounded-l-xl @5xl/overview:rounded-tr-none print:col-span-1 print:rounded-none print:bg-none print:p-3 print:text-slate-700'
          }
        >
          <dt className="font-medium">Closing value</dt>
          <dd className="mt-1 text-[clamp(0.875rem,9cqi,2.25rem)] leading-tight font-semibold tracking-tight text-white print:text-base print:text-slate-950">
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
            className="@container flex min-w-0 flex-wrap items-baseline justify-between gap-1 border-slate-200 p-3 @max-[12rem]/overview:px-2 @max-xl/overview:[&:nth-child(n+3)]:border-t @xl/overview:flex-col @xl/overview:items-start @xl/overview:justify-center @xl/overview:p-4 @xl/overview:[&:nth-child(n+3)]:border-l print:block print:border-l print:p-3"
          >
            <dt className="font-medium text-slate-600">{label}</dt>
            <dd
              className={
                'text-[clamp(0.875rem,9cqi,1.25rem)] font-semibold tracking-tight print:text-base ' +
                tone
              }
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
