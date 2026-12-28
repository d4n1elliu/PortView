import { useId, useRef, useState } from 'react'

import type { Statement } from '../api/statement'
import BrokerResults from '../features/reports/BrokerResults'
import { saveFile } from '../lib/download'
import { formatDate } from '../lib/format'
import { brokerPositions, reconcile, type ComparisonRow } from '../lib/reconciliation'
import { ACTION_BUTTON, FILE_INPUT, TEXT_INPUT } from '../lib/styles'
import Alert from './ui/Alert'
import Button from './ui/Button'

function template() {
  saveFile(
    new Blob(['ticker,quantity,currency,as_of\r\n'], { type: 'text/csv' }),
    'portview-broker-template.csv',
  )
}

interface Props {
  report: Statement
  canExport: boolean
}

export default function BrokerComparison({ report, canExport }: Props) {
  const notice = useId()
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
      className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:p-6 print:hidden"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Broker reconciliation</h2>
          <span className="rounded-md bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800">
            {report.currency} · {formatDate(report.date_to)}
          </span>
        </div>
        <p id={notice} className="mt-1 text-slate-600">
          Use sample data only. Load all closing positions, enter closing cash or check both.
          PortView compares them in this tab without uploading your file or changing the ledger.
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
        <div className="grid grid-cols-[1fr_auto] items-end gap-3 sm:grid-cols-[minmax(0,1fr)_12rem] lg:grid-cols-[minmax(0,1fr)_12rem_auto_auto]">
          <label className="min-w-0 font-medium max-sm:col-span-2">
            Broker positions CSV
            <input
              ref={fileInput}
              aria-describedby={notice}
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              className={FILE_INPUT + ' mt-1 w-full font-normal sm:h-10'}
              onChange={(e) => {
                clearResult()
                setFile(e.target.files?.[0])
              }}
            />
          </label>
          <label className="min-w-0 font-medium max-sm:col-span-2">
            Broker cash ({report.currency})
            <input
              className={TEXT_INPUT + ' mt-1 font-normal'}
              inputMode="decimal"
              aria-describedby={notice}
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
            <summary className="cursor-pointer py-1.5 font-medium">CSV format and limits</summary>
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
          <button type="button" className={ACTION_BUTTON} onClick={template}>
            Download CSV template
          </button>
        </div>
      </form>
      {error && <Alert variant="error">{error}</Alert>}
      {rows && <BrokerResults rows={rows} report={report} hasFile={!!file} canExport={canExport} />}
    </section>
  )
}
