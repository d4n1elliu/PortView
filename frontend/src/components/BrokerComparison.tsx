import { useRef, useState } from 'react'
import { Link } from 'react-router'

import type { Statement } from '../api/statement'
import { PAGE_SIZE } from '../config'
import { saveFile } from '../lib/download'
import { formatCount, formatDate, formatRange } from '../lib/format'
import { brokerPositions, displayAmount, reconcile } from '../lib/reconciliation'
import type { ComparisonRow } from '../lib/reconciliation'
import { FILE_INPUT, MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'
import Alert from './ui/Alert'
import Badge from './ui/Badge'
import Button from './ui/Button'
import Checkbox from './ui/Checkbox'
import Pagination from './ui/Pagination'

function Results({
  rows,
  currency,
  hasFile,
}: {
  rows: ComparisonRow[]
  currency: string
  hasFile: boolean
}) {
  const [reviewOnly, setReviewOnly] = useState(false)
  const [offset, setOffset] = useState(0)
  const issues = rows.filter((row) => row.status !== 'Match')
  const blocked = issues.filter((row) => row.status === 'Check ledger').length
  const shown = reviewOnly ? issues : rows
  const page = shown.slice(offset, offset + PAGE_SIZE)

  if (!rows.length)
    return <Alert variant="info">Neither source has an open position. Cash was not compared.</Alert>

  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold tabular-nums"
        >
          <span className="text-emerald-700">{rows.length - issues.length} matched</span>
          <span className={issues.length > blocked ? 'text-amber-800' : 'text-slate-500'}>
            {formatCount(issues.length - blocked, 'difference', 'differences')}
          </span>
          {blocked > 0 && <span className="text-red-700">{blocked} unverified</span>}
        </p>
        {issues.length > 0 && rows.length > issues.length && (
          <Checkbox
            label="Needs review only"
            checked={reviewOnly}
            onChange={(value) => {
              setOffset(0)
              setReviewOnly(value)
            }}
          />
        )}
      </div>
      {blocked > 0 && (
        <Alert variant="warning">
          PortView cannot verify oversold positions or cash affected by ledger errors. Check the
          statement warnings below.
        </Alert>
      )}
      <p className={MUTED_TEXT}>
        Difference is broker minus PortView.{' '}
        {hasFile
          ? 'Positions are in units. A missing position counts as zero.'
          : 'Only cash was compared.'}{' '}
        {!rows.some((row) => row.ticker === null) && 'Cash was not compared.'}
      </p>
      <table
        aria-label="Closing balance comparison"
        className="block w-full text-left tabular-nums sm:table"
      >
        <thead className="hidden text-xs text-slate-500 sm:table-header-group">
          <tr>
            <th scope="col" className="pb-2 font-medium">
              Balance
            </th>
            {['PortView', 'Broker', 'Difference', 'Status'].map((label) => (
              <th key={label} scope="col" className="pb-2 text-right font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block border-y border-slate-200 divide-y divide-slate-100 sm:table-row-group">
          {page.map((row) => (
            <tr
              key={row.ticker ?? 'cash'}
              className="grid grid-cols-3 items-start gap-2 py-3 sm:table-row"
            >
              <th scope="row" className="font-semibold wrap-anywhere sm:py-3">
                {row.ticker ?? 'Cash (' + currency + ')'}
              </th>
              {(
                [
                  ['PortView', row.portfolio],
                  ['Broker', row.broker],
                  ['Difference', row.difference],
                ] as const
              ).map(([label, value]) => (
                <td
                  className="row-start-2 align-top wrap-anywhere sm:py-3 sm:pl-2 sm:text-right"
                  key={label}
                >
                  <span className="block text-xs text-slate-500 sm:hidden">{label}</span>
                  {displayAmount(value, row.ticker === null, label === 'Difference')}
                </td>
              ))}
              <td className="col-span-2 col-start-2 row-start-1 text-right whitespace-nowrap sm:py-3 sm:pl-2">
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
      {shown.length > PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={MUTED_TEXT}>{formatRange(offset, page.length, shown.length)}</p>
          <Pagination
            offset={offset}
            pageSize={PAGE_SIZE}
            total={shown.length}
            onChange={setOffset}
          />
        </div>
      )}
      {issues.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {issues.some((row) => row.ticker !== null) && (
            <Link className={TEXT_LINK} to={ROUTES.trades} target="_blank" rel="noreferrer">
              Review trades
            </Link>
          )}
          {issues.some((row) => row.ticker === null) && (
            <Link className={TEXT_LINK} to={ROUTES.cash} target="_blank" rel="noreferrer">
              Review cash
            </Link>
          )}
          <span className={MUTED_TEXT}>Opens in a new tab</span>
        </div>
      )}
    </div>
  )
}

function template() {
  saveFile(
    new Blob(['ticker,quantity,currency,as_of\r\n'], { type: 'text/csv' }),
    'portview-broker-template.csv',
  )
}

export default function BrokerComparison({ report }: { report: Statement }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File>()
  const [cash, setCash] = useState('')
  const [busy, setBusy] = useState(false)
  const [rows, setRows] = useState<ComparisonRow[]>()
  const [error, setError] = useState<string>()

  function clearResult() {
    setRows(undefined)
    setError(undefined)
  }

  function reset() {
    clearResult()
    setCash('')
    setFile(undefined)
    if (fileInput.current) fileInput.current.value = ''
  }

  async function compare() {
    clearResult()
    setBusy(true)
    try {
      if (file && file.size > 1024 * 1024) throw new Error('Choose a CSV file up to 1 MB.')
      const positions = file ? brokerPositions(await file.text(), report) : undefined
      setRows(reconcile(report, positions, cash))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this file. Try another CSV.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-label="Broker reconciliation"
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 text-sm print:hidden sm:p-6"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Broker reconciliation</h2>
          <span className="font-medium text-teal-700">
            {report.currency} · {formatDate(report.date_to)}
          </span>
        </div>
        <p className="mt-1 text-slate-600">
          Choose all closing positions, enter closing cash or check both. Your data stays in this
          tab. The ledger stays unchanged.
        </p>
      </div>
      <form
        className="space-y-3"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy && (file || cash.trim())) void compare()
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 grow font-medium">
            Broker positions CSV
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              className={FILE_INPUT + ' mt-1 h-10 w-full max-w-full font-normal'}
              onChange={(e) => {
                clearResult()
                setFile(e.target.files?.[0])
              }}
            />
          </label>
          <label className="w-full font-medium sm:w-48">
            Broker cash ({report.currency})
            <input
              className={TEXT_INPUT + ' mt-1 font-normal'}
              inputMode="decimal"
              placeholder="Optional"
              value={cash}
              disabled={busy}
              onChange={(e) => {
                clearResult()
                setCash(e.target.value)
              }}
            />
          </label>
          <Button type="submit" disabled={busy || (!file && !cash.trim())}>
            {busy ? 'Checking…' : 'Compare balances'}
          </Button>
          <Button variant="secondary" onClick={reset} disabled={busy || (!file && !cash)}>
            Clear
          </Button>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <details className="max-w-2xl text-slate-600">
            <summary className="cursor-pointer font-medium">CSV format and limits</summary>
            <p className="mt-2">
              Include every open position, with one row per ticker and up to six decimal places for
              units. If you omit currency or date, check that the file matches the statement.
            </p>
            <pre className="my-2 rounded bg-slate-50 p-3 text-xs whitespace-pre-wrap wrap-anywhere">
              ticker,quantity,currency,as_of{'\n'}BHP,100.5,{report.currency},{report.date_to}
            </pre>
            <p>
              UTF-8 CSV · Up to 1 MB and 5,000 rows. You can also use a PortView positions export.
            </p>
          </details>
          <button type="button" className={TEXT_LINK} onClick={template}>
            Download CSV template
          </button>
        </div>
      </form>
      {error && <Alert variant="error">{error}</Alert>}
      {rows && <Results rows={rows} currency={report.currency} hasFile={!!file} />}
    </section>
  )
}
