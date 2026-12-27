import type { Holding } from '../api/types'
import { NO_VALUE, formatCount, formatCurrency, formatSignedPercent } from '../lib/format'
import { allPositionsClosed, summariseHoldings, sumMoney } from '../lib/holdings'
import { priceCoverage, summariseValuation } from '../lib/valuation'
import Profit from './Profit'

function CurrencySummary({ holdings, currency }: { holdings: Holding[]; currency: string }) {
  const { positions, costBasis, realisedPnl } = summariseHoldings(holdings)
  const { priced, partial } = priceCoverage(holdings)
  const valuation = summariseValuation(priced)
  const valued = priced.length > 0 || allPositionsClosed(holdings)
  const stats = [
    {
      label: partial ? 'Unrealised P&L (partial)' : 'Unrealised P&L',
      value: valued ? <Profit amount={valuation.unrealisedPnl} currency={currency} /> : NO_VALUE,
    },
    { label: 'Total cost basis', value: formatCurrency(costBasis, currency) },
    { label: 'Realised P&L', value: <Profit amount={realisedPnl} currency={currency} /> },
    {
      label: 'Cash income',
      value: formatCurrency(sumMoney(holdings.map((h) => h.cash_income)), currency),
    },
  ]

  return (
    <section
      aria-label={currency + ' holdings summary'}
      className="grid min-w-0 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 md:grid-cols-[1fr_2fr] lg:grid-cols-[1fr_3fr]"
    >
      <div className="flex min-w-0 flex-col justify-center gap-1 bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 px-5 py-4 text-white sm:px-6 sm:py-5">
        <dl className="wrap-anywhere text-sm font-medium text-slate-200">
          <dt>{partial ? 'Market value (partial)' : 'Market value'}</dt>
          <dd className="mt-1 w-full text-3xl font-semibold tracking-tight text-white tabular-nums">
            {valued ? formatCurrency(valuation.marketValue, currency) : NO_VALUE}
          </dd>
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <span>
            {currency} · {formatCount(positions, 'position', 'positions')}
          </span>
          {!partial && valuation.unrealisedReturn !== null && (
            <span className="font-medium text-slate-100">
              {formatSignedPercent(valuation.unrealisedReturn)} on cost
            </span>
          )}
        </div>
      </div>
      <dl className="grid min-w-0 grid-cols-2 gap-px bg-slate-200 lg:grid-cols-4">
        {stats.map(({ label, value }) => (
          <div
            key={label}
            className="@container flex min-w-0 flex-col justify-center bg-white px-3 py-3 sm:px-5"
          >
            <dt className="text-sm font-medium text-slate-600">{label}</dt>
            <dd className="mt-1 text-[clamp(0.875rem,11.5cqi,1.25rem)] font-semibold tabular-nums wrap-anywhere">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export default function HoldingsSummary({ holdings }: { holdings: Holding[] }) {
  const groups = new Map<string, Holding[]>()
  for (const holding of holdings) {
    const group = groups.get(holding.currency)
    if (group) group.push(holding)
    else groups.set(holding.currency, [holding])
  }
  return Array.from(groups, ([currency, rows]) => (
    <CurrencySummary key={currency} currency={currency} holdings={rows} />
  ))
}
