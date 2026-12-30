import { memo, useState, type ReactNode } from 'react'
import type { PositionMark, Statement, StatementPosition } from '../api/statement'
import { APP_NAME } from '../config'
import BalanceOverview from '../features/reports/BalanceOverview'
import SearchInput from './ui/SearchInput'
import { formatCurrency, formatDate, formatProfit, formatQuantity, NO_VALUE } from '../lib/format'
import { sumMoney } from '../lib/holdings'
import { profitColour } from '../lib/profit'
import Alert from './ui/Alert'

function money(value: string | null, currency: string) {
  return value === null ? NO_VALUE : formatCurrency(value, currency)
}

function Profit({ value, currency }: { value: string | null; currency: string }) {
  return value === null ? (
    NO_VALUE
  ) : (
    <span className={profitColour(value)}>{formatProfit(value, currency)}</span>
  )
}

function Warnings({ report }: { report: Statement }) {
  const messages: string[] = []
  for (const boundary of ['opening', 'closing'] as const) {
    for (const status of ['missing', 'stale'] as const) {
      const tickers = report.positions
        .filter((row) => row[boundary].price_status === status)
        .map((row) => row.ticker)
      if (tickers.length)
        messages.push(
          (status === 'missing' ? 'Missing' : 'Stale') +
            ' ' +
            boundary +
            ' prices for ' +
            tickers.join(', ') +
            '.',
        )
    }
  }
  const short = report.positions.filter((row) => row.oversold).map((row) => row.ticker)
  if (short.length) messages.push('Sales exceeded units held for ' + short.join(', ') + '.')
  if (report.first_shortfall_on)
    messages.push(
      'Cash fell below zero on ' +
        formatDate(report.first_shortfall_on) +
        '. Check earlier deposits.',
    )
  if (!messages.length) return null
  return (
    <Alert variant="warning">
      <p className="font-semibold">Review the statement data</p>
      {messages.map((message) => (
        <p key={message}>{message}</p>
      ))}
      <p>Stale prices are included. A dash indicates an unavailable amount.</p>
    </Alert>
  )
}

function CashSummary({ report }: { report: Statement }) {
  const { currency, opening, closing } = report
  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-12 print:grid-cols-2 print:break-inside-avoid">
      <div className="@container/balances">
        <h3 className="mb-3 font-semibold">Portfolio value</h3>
        <table
          aria-label="Opening and closing balances"
          className="w-full table-fixed text-right tabular-nums @max-sm/balances:block print:table"
        >
          <thead className="text-xs text-slate-500 @max-sm/balances:sr-only print:not-sr-only">
            <tr>
              <th className="w-1/4 text-left font-medium">Balance</th>
              <th className="font-medium">{formatDate(opening.as_of)}</th>
              <th className="font-medium">{formatDate(closing.as_of)}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 @max-sm/balances:block print:table-row-group">
            {(
              [
                ['Holdings', 'holdings'],
                ['Cash', 'cash'],
                ['Total', 'total'],
              ] as const
            ).map(([label, key]) => (
              <tr
                key={key}
                className="last:font-semibold @max-sm/balances:grid @max-sm/balances:gap-1 @max-sm/balances:py-2 print:table-row"
              >
                <th scope="row" className="text-left font-medium @sm/balances:py-2">
                  {label}
                </th>
                {[opening, closing].map((balance) => (
                  <td
                    key={balance.as_of}
                    className="@max-sm/balances:flex @max-sm/balances:flex-wrap @max-sm/balances:items-baseline @max-sm/balances:gap-x-2 print:table-cell"
                  >
                    <span
                      aria-hidden="true"
                      className="text-xs font-normal text-slate-600 @sm/balances:hidden print:hidden"
                    >
                      {formatDate(balance.as_of)}
                    </span>
                    <span className="ml-auto">{money(balance[key], currency)}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h3 className="mb-2 font-semibold">Cash movements</h3>
        <dl className="divide-y divide-slate-100 tabular-nums">
          {[
            ['Deposits', report.deposits],
            ['Withdrawals', -Number(report.withdrawals)],
            ['Purchases including fees', -Number(report.purchases)],
            ['Net sale proceeds', report.sales],
            ['Dividends and distributions', report.income],
          ].map(([label, amount]) => (
            <div key={label} className="flex flex-wrap items-baseline gap-x-2 py-1.5">
              <dt className="text-slate-600">{label}</dt>
              <dd className="ml-auto">
                {amount === null ? NO_VALUE : formatProfit(amount, currency)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

function Mark({ mark, currency }: { mark: PositionMark; currency: string }) {
  return (
    <>
      <span className="block font-medium">{money(mark.value, currency)}</span>
      {Number(mark.quantity) > 0 && (
        <div className="text-xs text-slate-500">
          {formatQuantity(mark.quantity)} units
          {mark.price !== null && <> × {formatCurrency(mark.price, currency, 6)}</>}
          <span className="block">
            {mark.price_status === 'stale' && 'Stale · '}
            {mark.price_date ? formatDate(mark.price_date) : 'No price'}
          </span>
        </div>
      )}
    </>
  )
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <td className="align-top @5xl/positions:py-3 @5xl/positions:pl-3 print:table-cell print:py-2 print:pl-2">
      <span className="block text-xs text-slate-500 @5xl/positions:hidden print:hidden">
        {label}
      </span>
      {children}
    </td>
  )
}

const PositionCells = memo(function PositionCells({
  row,
  currency,
}: {
  row: StatementPosition
  currency: string
}) {
  return (
    <>
      <th
        scope="row"
        className="col-span-full text-left align-top font-semibold @5xl/positions:max-w-48 @5xl/positions:py-3 print:max-w-36 print:py-2"
      >
        {row.ticker}
        {row.oversold && <span className="ml-2 text-xs text-amber-800">Oversold</span>}
        <span className="block text-xs font-normal text-slate-500">{row.name}</span>
      </th>
      <Cell label="Opening value">
        <Mark mark={row.opening} currency={currency} />
      </Cell>
      <Cell label="Closing value">
        <Mark mark={row.closing} currency={currency} />
      </Cell>
      <Cell label="Net trade cash">{money(row.trade_cash, currency)}</Cell>
      <Cell label="Income">{money(row.income, currency)}</Cell>
      <Cell label="Period P&L">
        <Profit value={row.pnl} currency={currency} />
      </Cell>
    </>
  )
})

interface StatementProps {
  report: Statement
  canExport: boolean
}

function Positions({ report, canExport }: StatementProps) {
  const { positions, currency } = report
  const [query, setQuery] = useState('')
  const term = query.trim().toUpperCase()
  const matches = (position: StatementPosition) =>
    !term || (position.ticker + ' ' + position.name).toUpperCase().includes(term)
  const found = term ? positions.filter(matches).length : positions.length
  return (
    <div className="@container/positions border-t border-slate-200 pt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">Positions</h3>
        {positions.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-3 max-sm:w-full print:hidden">
            {term && (
              <p role="status" className="text-sm text-slate-600">
                {found} of {positions.length} ·{' '}
                {canExport
                  ? 'Print and CSV include all positions.'
                  : 'Print includes all positions.'}
              </p>
            )}
            <SearchInput
              label="Find a position"
              placeholder="Ticker or company"
              value={query}
              onChange={setQuery}
            />
          </div>
        )}
      </div>
      {term && !found && (
        <p className="py-3 text-slate-600 print:hidden">No positions match your search.</p>
      )}
      {!positions.length ? (
        <p>No positions or investment activity for this period.</p>
      ) : (
        <table
          aria-label="Statement positions"
          className="block w-full tabular-nums @5xl/positions:table @5xl/positions:table-fixed @5xl/positions:text-right print:table print:table-fixed print:text-right"
        >
          <thead className="hidden text-xs text-slate-500 @5xl/positions:table-header-group print:table-header-group">
            <tr>
              {[
                'Security',
                'Opening value',
                'Closing value',
                'Net trade cash',
                'Income',
                'Period P&L',
              ].map((label) => (
                <th
                  key={label}
                  className="border-b border-slate-200 pb-2 font-medium first:text-left"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="block divide-y divide-slate-100 @5xl/positions:table-row-group print:table-row-group">
            {positions.map((row) => (
              <tr
                key={row.ticker}
                className={
                  matches(row)
                    ? 'grid gap-3 py-4 @min-[20rem]/positions:grid-cols-2 @5xl/positions:table-row print:table-row'
                    : 'hidden print:table-row'
                }
              >
                <PositionCells row={row} currency={currency} />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export default function StatementReport({ report, canExport }: StatementProps) {
  const { currency, opening, closing } = report
  return (
    <article
      aria-label="Portfolio statement"
      className="statement-report space-y-6 rounded-xl border border-slate-200 bg-white p-4 text-sm wrap-anywhere shadow-sm @max-[14rem]/statement:px-2 sm:p-6 print:shadow-none"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-teal-700">
            {APP_NAME} · {currency}
          </p>
          <h2 className="mt-1 text-xl font-semibold">
            {formatDate(report.date_from)} – {formatDate(report.date_to)}
          </h2>
        </div>
        <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 print:hidden">
          As of {formatDate(closing.as_of)}
        </span>
      </div>
      <Warnings report={report} />
      <BalanceOverview
        currency={currency}
        opening={opening.total}
        closing={closing.total}
        holdings={closing.holdings}
        cash={closing.cash}
        pnl={report.pnl}
        detail={{
          label: 'Net deposits',
          value: formatProfit(sumMoney([report.deposits, '-' + report.withdrawals]), currency),
        }}
        unavailable={NO_VALUE}
      />
      <CashSummary report={report} />
      <Positions report={report} canExport={canExport} />
      <div className="space-y-1 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-600">
        <p>
          Values in {currency} use the close before the first day and include activity through the
          last day.
        </p>
        <p>
          Period P&L includes fees and net income, and excludes deposits and withdrawals. Net trade
          cash is sales less purchases after fees.
        </p>
      </div>
    </article>
  )
}
