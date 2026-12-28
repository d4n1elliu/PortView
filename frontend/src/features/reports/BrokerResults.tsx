import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'

import type { Statement } from '../../api/statement'
import DownloadButton from '../../components/DownloadButton'
import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import Pagination from '../../components/ui/Pagination'
import { PAGE_SIZE } from '../../config'
import { formatCount, formatRange } from '../../lib/format'
import {
  COMPARISON_STATUSES,
  differencesCsv,
  displayAmount,
  filterBalances,
  type ComparisonFilters,
  type ComparisonRow,
} from '../../lib/reconciliation'
import { MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import SearchIcon from '../search/SearchIcon'

const defaults: ComparisonFilters = { query: '', status: 'all', balance: 'all' }

interface Props {
  rows: ComparisonRow[]
  report: Statement
  hasFile: boolean
  canExport: boolean
}

export default function BrokerResults({ rows, report, hasFile, canExport }: Props) {
  const [filters, setFilters] = useState(defaults)
  const [offset, setOffset] = useState(0)
  const results = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const range = useRef<HTMLParagraphElement>(null)
  const { currency, date_to } = report
  const counts = useMemo(() => {
    const totals = new Map<ComparisonRow['status'], number>()
    for (const row of rows) totals.set(row.status, (totals.get(row.status) ?? 0) + 1)
    return totals
  }, [rows])
  const matched = counts.get('Match') ?? 0
  const blocked = counts.get('Check ledger') ?? 0
  const differences = rows.length - matched - blocked
  const hasCash = rows.some((row) => row.ticker === null)
  const active = filters.query || filters.status !== 'all' || filters.balance !== 'all'
  const shown = filterBalances(rows, currency, filters)
  const issues = shown.filter((row) => row.status !== 'Match')
  const page = shown.slice(offset, offset + PAGE_SIZE)

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true })
    results.current?.scrollIntoView?.({ block: 'nearest' })
  }, [rows])

  function update(change: Partial<ComparisonFilters>) {
    setOffset(0)
    setFilters({ ...filters, ...change })
  }

  if (!rows.length)
    return <Alert variant="info">Neither source has an open position. Cash was not compared.</Alert>

  return (
    <div ref={results} className="scroll-mt-4 space-y-4 border-t border-slate-200 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 ref={heading} tabIndex={-1} className="w-fit rounded text-base font-semibold">
            Comparison results
          </h3>
          <p role="status" className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-medium tabular-nums">
            <span className="text-emerald-800">{matched} matched</span>
            <span className={differences ? 'text-amber-800' : 'text-slate-600'}>
              {formatCount(differences, 'difference', 'differences')}
            </span>
            {blocked > 0 && <span className="text-red-700">{blocked} unverified</span>}
          </p>
        </div>
        {canExport && matched < rows.length && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-sm:w-full sm:flex-col sm:items-end">
            <DownloadButton
              label="Export differences CSV"
              fileName={['portview-broker-differences', currency, date_to].join('-') + '.csv'}
              disabled={!issues.length}
              download={async () =>
                new Blob([differencesCsv(report, issues)], { type: 'text/csv;charset=utf-8' })
              }
            />
            <p className="text-xs text-slate-600">
              {issues.length ? (
                <>
                  {formatCount(issues.length, 'row', 'rows')}
                  {shown.length > PAGE_SIZE && ' across all pages'} · excludes matches
                </>
              ) : (
                'No differences to export'
              )}
            </p>
          </div>
        )}
      </div>
      {blocked > 0 && (
        <Alert variant="warning">
          Check the statement warnings for oversold positions or unavailable cash.
          {canExport && ' The CSV includes “Check ledger” rows with unknown amounts left blank.'}
        </Alert>
      )}
      <p className={MUTED_TEXT}>
        Difference is broker minus PortView.{' '}
        {hasFile
          ? 'Positions are in units. A missing position counts as zero.'
          : 'Only cash was compared.'}{' '}
        {!hasCash && 'Cash was not compared.'}
      </p>
      {rows.length > 1 && (
        <div role="group" aria-label="Filter comparison" className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 grow basis-full md:basis-60">
            <span className="font-medium">Search balances</span>
            <span className="relative mt-1 block">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-600">
                <SearchIcon />
              </span>
              <input
                ref={search}
                type="search"
                autoComplete="off"
                maxLength={120}
                className={TEXT_INPUT + ' pl-10'}
                placeholder={hasCash ? 'Ticker, company or cash' : 'Ticker or company'}
                value={filters.query}
                onChange={(e) => update({ query: e.target.value })}
              />
            </span>
          </label>
          {hasCash && (
            <label className="min-w-0 grow basis-36 md:max-w-48">
              <span className="font-medium">Balance type</span>
              <select
                value={filters.balance}
                className={TEXT_INPUT + ' mt-1'}
                onChange={(e) =>
                  update({ balance: e.target.value as ComparisonFilters['balance'] })
                }
              >
                <option value="all">All balances</option>
                <option value="positions">Positions</option>
                <option value="cash">Cash</option>
              </select>
            </label>
          )}
          {counts.size > 1 && (
            <label className="min-w-0 grow basis-48 md:max-w-56">
              <span className="font-medium">Comparison status</span>
              <select
                value={filters.status}
                className={TEXT_INPUT + ' mt-1'}
                onChange={(e) => update({ status: e.target.value as ComparisonFilters['status'] })}
              >
                <option value="all">All statuses</option>
                {matched > 0 && <option value="review">Needs review only</option>}
                {COMPARISON_STATUSES.map(
                  (status) =>
                    counts.has(status) && (
                      <option key={status} value={status}>
                        {status} ({counts.get(status)})
                      </option>
                    ),
                )}
              </select>
            </label>
          )}
        </div>
      )}
      {rows.length > 1 && (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 sm:min-h-8">
          <p
            ref={range}
            tabIndex={-1}
            role="status"
            className={MUTED_TEXT + ' scroll-mt-12 tabular-nums'}
          >
            {shown.length > PAGE_SIZE ? (
              <span>{formatRange(offset, page.length, shown.length)}</span>
            ) : (
              formatCount(shown.length, 'balance', 'balances')
            )}
            {active && ' · ' + rows.length + ' total'}
          </p>
          {active && (
            <button
              type="button"
              className={TEXT_LINK + ' min-h-11 sm:min-h-8'}
              onClick={() => {
                update(defaults)
                search.current?.focus()
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      {page.length ? (
        <BalanceTable rows={page} currency={currency} />
      ) : (
        <p className="rounded-lg bg-slate-50 p-4 text-center text-slate-700">
          No balances match these filters.
        </p>
      )}
      <Pagination
        offset={offset}
        pageSize={PAGE_SIZE}
        total={shown.length}
        onChange={(next) => {
          setOffset(next)
          range.current?.focus({ preventScroll: true })
          range.current?.scrollIntoView?.({ block: 'start' })
        }}
      />
      {issues.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {issues.some((row) => row.ticker !== null) && (
            <Link
              className={TEXT_LINK + ' py-2'}
              to={ROUTES.trades}
              target="_blank"
              rel="noreferrer"
            >
              Review trades
            </Link>
          )}
          {issues.some((row) => row.ticker === null) && (
            <Link className={TEXT_LINK + ' py-2'} to={ROUTES.cash} target="_blank" rel="noreferrer">
              Review cash
            </Link>
          )}
          <span className={MUTED_TEXT}>Opens in a new tab</span>
        </div>
      )}
    </div>
  )
}

function BalanceTable({ rows, currency }: { rows: ComparisonRow[]; currency: string }) {
  return (
    <table
      aria-label="Closing balance comparison"
      className="block w-full text-left tabular-nums wrap-anywhere md:table md:table-fixed"
    >
      <thead className="hidden bg-slate-50 text-xs text-slate-600 md:table-header-group">
        <tr>
          <th scope="col" className="w-1/4 rounded-l-lg px-3 py-2 font-medium">
            Balance
          </th>
          {['PortView', 'Broker', 'Difference', 'Status'].map((label) => (
            <th
              key={label}
              scope="col"
              className="px-3 py-2 text-right font-medium last:rounded-r-lg"
            >
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="block divide-y divide-slate-200 border-y border-slate-200 md:table-row-group md:border-t-0">
        {rows.map((row) => (
          <tr
            key={row.ticker ?? 'cash'}
            className="grid grid-cols-[1fr_auto] items-start gap-x-2 gap-y-1.5 py-3 md:table-row"
          >
            <th scope="row" className="font-semibold md:p-3">
              {row.ticker ?? 'Cash (' + currency + ')'}
              {row.name && row.name !== row.ticker && (
                <span className="mt-0.5 block text-xs font-normal text-slate-600">{row.name}</span>
              )}
            </th>
            {(
              [
                ['PortView', row.portfolio],
                ['Broker', row.broker],
                ['Difference', row.difference],
              ] as const
            ).map(([label, value]) => (
              <td
                className="col-span-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-right md:table-cell md:p-3"
                key={label}
              >
                <span className="shrink-0 text-slate-600 md:hidden">{label}</span>
                <span
                  className={
                    'ml-auto max-w-full' + (label === 'Difference' && value ? ' font-semibold' : '')
                  }
                >
                  {displayAmount(value, row.ticker === null, label === 'Difference')}
                </span>
              </td>
            ))}
            <td className="col-start-2 row-start-1 text-right md:p-3">
              <Badge
                tone={
                  row.status === 'Match'
                    ? 'positive'
                    : row.status === 'Check ledger'
                      ? 'negative'
                      : 'warning'
                }
              >
                {row.status}
              </Badge>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
