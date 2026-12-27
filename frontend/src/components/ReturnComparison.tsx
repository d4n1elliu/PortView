import { useState } from 'react'

import type { InvestorFlow, PortfolioReturns, ReturnRate } from '../api/types'
import { LOCALE } from '../config'
import { formatDate, formatProfit, NO_VALUE } from '../lib/format'
import { profitColour } from '../lib/profit'
import { FOCUS_OUTLINE, MUTED_TEXT } from '../lib/styles'
import Pagination from './ui/Pagination'
import ScrollableTable from './ui/ScrollableTable'

const percent = new Intl.NumberFormat(LOCALE, {
  style: 'percent',
  signDisplay: 'exceptZero',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const labels = {
  opening: 'Opening value',
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  closing: 'Closing value',
}
const PAGE_SIZE = 10

function Rate({
  label,
  rate,
  annualLabel,
}: {
  label: string
  rate: ReturnRate
  annualLabel: string
}) {
  return (
    <div>
      <dt className="text-sm font-medium text-slate-700">{label}</dt>
      <dd className="mt-1 tabular-nums wrap-anywhere">
        <span className={'text-xl font-semibold ' + profitColour(rate.period_return ?? 0)}>
          {rate.period_return === null ? NO_VALUE : percent.format(Number(rate.period_return))}
        </span>
        {rate.annualised !== null && (
          <span className="mt-0.5 block text-sm text-slate-600">
            {annualLabel} {percent.format(Number(rate.annualised))}
          </span>
        )}
        {rate.reason && <span className="block text-sm text-amber-800">{rate.reason}</span>}
      </dd>
    </div>
  )
}

function InvestorFlows({ flows, currency }: { flows: InvestorFlow[]; currency: string }) {
  const [offset, setOffset] = useState(0)
  return (
    <details className="text-sm">
      <summary className={'cursor-pointer font-medium ' + FOCUS_OUTLINE}>
        Cash flows used for XIRR
      </summary>
      <p className="mt-2 text-slate-600">
        Opening value and deposits are money invested (−). Withdrawals and closing value are money
        received or still held (+). Flows on the same date are combined. Trades, fees and income
        already affect the account value.
      </p>
      <div className="mt-2">
        <ScrollableTable
          label={`Investor cash flows in ${currency}`}
          className="w-full whitespace-nowrap text-left tabular-nums"
        >
          <thead className="text-xs text-slate-600">
            <tr>
              <th scope="col" className="py-2">
                Date
              </th>
              <th scope="col" className="pl-4">
                Flow
              </th>
              <th scope="col" className="pl-4 text-right">
                Amount ({currency})
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {flows.slice(offset, offset + PAGE_SIZE).map((flow) => (
              <tr key={flow.date + flow.kind}>
                <th scope="row" className="py-2 font-normal">
                  {formatDate(flow.date)}
                </th>
                <td className="pl-4">{labels[flow.kind]}</td>
                <td className="pl-4 text-right font-medium">
                  {formatProfit(flow.amount, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </ScrollableTable>
      </div>
      <Pagination offset={offset} pageSize={PAGE_SIZE} total={flows.length} onChange={setOffset} />
    </details>
  )
}

export default function ReturnComparison({
  returns,
  currency,
}: {
  returns: PortfolioReturns
  currency: string
}) {
  const { start_date, end_date, money_weighted, time_weighted, flows } = returns
  const sharedReason = money_weighted.reason === time_weighted.reason && money_weighted.reason
  return (
    <section
      aria-label="Returns including cash"
      className="space-y-3 rounded-lg bg-slate-50 px-4 py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="font-semibold">Returns including cash</h3>
        {start_date && end_date && start_date !== end_date && (
          <span className={MUTED_TEXT}>
            {formatDate(start_date)} – {formatDate(end_date)}
          </span>
        )}
      </div>
      {sharedReason ? (
        <p className="text-sm text-slate-700">{sharedReason}</p>
      ) : (
        <>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Rate
              label="Money-weighted return"
              rate={money_weighted}
              annualLabel="Annualised XIRR"
            />
            <Rate label="Time-weighted return" rate={time_weighted} annualLabel="Annualised" />
          </dl>
          <p className="text-sm text-slate-600">
            Money weighting reflects when and how much you deposited or withdrew. Time weighting
            removes the effect of those transfers. Both include idle cash.
            {money_weighted.annualised === null &&
              time_weighted.annualised === null &&
              ' Annualised rates appear after 365 days.'}
          </p>
        </>
      )}
      {flows.length > 0 && <InvestorFlows flows={flows} currency={currency} />}
    </section>
  )
}
