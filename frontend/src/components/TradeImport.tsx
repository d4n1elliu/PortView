import { useRef, useState } from 'react'
import { messageFrom } from '../api/client'
import { rowErrorsFrom } from '../api/imports'
import { TRADE_CSV_COLUMNS, importTrades, previewTrades } from '../api/trades'
import type { ImportRowError, PreviewRow, TradePreview } from '../api/types'
import {
  formatCount,
  formatCurrency,
  formatDate,
  formatQuantity,
  UNIT_PRICE_DECIMALS,
} from '../lib/format'
import { FILE_INPUT, MUTED_TEXT } from '../lib/styles'
import Alert from './ui/Alert'
import Button from './ui/Button'
import Card from './ui/Card'
import DataTable from './ui/DataTable'
import type { Column } from './ui/DataTable'
import Pagination from './ui/Pagination'

function duplicate(row: PreviewRow) {
  return row.saved_matches > 0 || row.repeats_row !== null
}

function Errors({ errors }: { errors: ImportRowError[] }) {
  return (
    <ul className="max-h-48 overflow-auto">
      {errors.map(({ row, column, message }, i) => (
        <li key={i}>
          Row {row}, {column} · {message}
        </li>
      ))}
    </ul>
  )
}

interface Props {
  tickers: string[]
  onImported: () => void
}

function TradeImport({ tickers, onImported }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<TradePreview>()
  const [pending, setPending] = useState<number[]>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ message: string; errors: ImportRowError[] }>()
  const [success, setSuccess] = useState('')
  const [matchesOnly, setMatchesOnly] = useState(false)
  const [offset, setOffset] = useState(0)
  const matches = preview?.rows.filter(duplicate) ?? []
  const kept = matches.filter((row) => row.selected).map((row) => row.trade.row_number)
  const selected = new Set(pending ?? kept)
  const rows = matchesOnly ? matches : (preview?.rows ?? [])
  const count = preview ? preview.buys + preview.sells : 0

  function reset(next?: File) {
    setFile(next)
    setPreview(undefined)
    setPending(undefined)
    setFailure(undefined)
    setSuccess('')
    setOffset(0)
    setMatchesOnly(false)
    if (!next && input.current) input.current.value = ''
  }

  async function review(keep: number[], confirm = false) {
    if (!file) return
    setBusy(true)
    setFailure(undefined)
    try {
      if (confirm && preview) {
        const { imported } = await importTrades(file, keep, preview.review)
        reset()
        setSuccess(
          'Imported ' + formatCount(imported, 'trade', 'trades') + ' from ' + file.name + '.',
        )
        onImported()
      } else {
        setPreview(await previewTrades(file, keep))
        setPending(undefined)
        setOffset(0)
        setMatchesOnly(false)
      }
    } catch (error) {
      reset(file)
      setFailure({
        message: messageFrom(error, 'Could not check this file.'),
        errors: rowErrorsFrom(error),
      })
    } finally {
      setBusy(false)
    }
  }

  const columns: Column<PreviewRow>[] = [
    { header: 'Row', render: (r) => r.trade.row_number },
    {
      header: 'Import',
      render: (r) =>
        duplicate(r) ? (
          <label className="flex items-center gap-2 whitespace-nowrap">
            <input
              type="checkbox"
              aria-label={'Include row ' + r.trade.row_number}
              disabled={busy}
              checked={selected.has(r.trade.row_number)}
              onChange={(e) => {
                if (e.target.checked) selected.add(r.trade.row_number)
                else selected.delete(r.trade.row_number)
                setPending([...selected])
              }}
            />
            <span className="text-amber-800">
              {r.saved_matches ? 'Already saved' : 'Same as row ' + r.repeats_row}
            </span>
          </label>
        ) : (
          <span className="text-emerald-700">New</span>
        ),
    },
    {
      header: 'Date',
      className: 'whitespace-nowrap',
      render: (r) => formatDate(r.trade.trade_date),
    },
    { header: 'Ticker', render: (r) => r.trade.ticker },
    { header: 'Side', render: (r) => r.trade.side },
    { header: 'Quantity', align: 'right', render: (r) => formatQuantity(r.trade.quantity) },
    {
      header: 'Price',
      align: 'right',
      render: (r) => formatCurrency(r.trade.price, r.currency, UNIT_PRICE_DECIMALS),
    },
    { header: 'Fees', align: 'right', render: (r) => formatCurrency(r.trade.fees, r.currency) },
  ]

  return (
    <Card title="Import trades" padded={false} aside={preview && 'Preview · Nothing saved yet'}>
      <div className="space-y-3 px-6 pb-4">
        <details className={MUTED_TEXT}>
          <summary className="cursor-pointer">CSV format and supported tickers</summary>
          <p className="mt-2 break-words">
            {TRADE_CSV_COLUMNS.join(', ')}. Fees are optional. Use YYYY-MM-DD and BUY or SELL.
          </p>
          <p>Sales must be covered on the trade date. Saved trades come first, then file order.</p>
          {tickers.length > 0 && <p>Known tickers: {tickers.join(', ')}.</p>}
        </details>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={input}
            className={FILE_INPUT + ' max-w-full'}
            aria-label="CSV file"
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(e) => reset(e.target.files?.[0])}
          />
          {preview ? (
            <Button variant="secondary" disabled={busy} onClick={() => reset()}>
              Cancel
            </Button>
          ) : (
            <Button disabled={busy || !file} onClick={() => review([])}>
              {busy ? 'Checking…' : 'Preview trades'}
            </Button>
          )}
        </div>
        {failure && (
          <Alert variant="error">
            {failure.message}
            <Errors errors={failure.errors} />
          </Alert>
        )}
        {success && <Alert variant="success">{success}</Alert>}
        {matches.length > 0 && (
          <Alert variant="warning">
            <p>
              {formatCount(matches.length, 'possible duplicate', 'possible duplicates')}. Only
              include a match if it represents a separate trade.
            </p>
            <label className="mt-2 flex items-center gap-2">
              <input
                type="checkbox"
                checked={matchesOnly}
                onChange={() => {
                  setMatchesOnly(!matchesOnly)
                  setOffset(0)
                }}
              />
              Show matches only
            </label>
          </Alert>
        )}
      </div>
      {preview && (
        <>
          <DataTable
            label="Trade import preview"
            columns={columns}
            rows={rows.slice(offset, offset + 10)}
            getRowKey={(r) => r.trade.row_number}
          />
          <Pagination offset={offset} total={rows.length} pageSize={10} onChange={setOffset} />
          <div className="space-y-3 border-t border-slate-200 p-5">
            {pending ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {pending.length} of {matches.length} matches included. Review the updated totals
                  before importing.
                </span>
                <Button disabled={busy} onClick={() => review(pending)}>
                  {busy ? 'Checking…' : 'Update preview'}
                </Button>
              </div>
            ) : (
              <>
                {preview.errors.length > 0 && (
                  <Alert variant="error">
                    <Errors errors={preview.errors} />
                  </Alert>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm">
                    <p className="font-medium">
                      {formatCount(preview.buys, 'buy', 'buys')} ·{' '}
                      {formatCount(preview.sells, 'sell', 'sells')} · {preview.rows.length - count}{' '}
                      skipped
                    </p>
                    {Object.entries(preview.fees).map(([currency, amount]) => (
                      <p className={MUTED_TEXT} key={currency}>
                        Fees ({currency}) {formatCurrency(amount, currency)}
                      </p>
                    ))}
                  </div>
                  <Button
                    disabled={!count || busy || preview.errors.length > 0}
                    onClick={() => review(kept, true)}
                  >
                    {busy ? 'Checking…' : 'Confirm import (' + count + ')'}
                  </Button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </Card>
  )
}
export default TradeImport
