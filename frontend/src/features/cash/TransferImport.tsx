import { useState } from 'react'

import { messageFrom } from '../../api/client'
import { rowErrorsFrom } from '../../api/imports'
import type { ImportRowError } from '../../api/types'
import ImportErrors from '../../components/ImportErrors'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import { formatCount, formatCurrency } from '../../lib/format'
import { FILE_INPUT, MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { importTransfers, previewTransfers, type TransferPreview } from './api'
import TransferRows from './TransferRows'

interface Props {
  currencies: string[]
  onClose: () => void
  onImported: (message: string) => void
}

function BalanceChanges({ balances }: Pick<TransferPreview, 'balances'>) {
  return balances.map(({ currency, before, deposits, withdrawals, after }) => (
    <section key={currency} className="rounded-lg bg-slate-50 p-4">
      <h3 className="mb-2 font-semibold">{currency} cash</h3>
      <dl className="grid grid-cols-2 gap-3 wrap-anywhere tabular-nums sm:grid-cols-4">
        {Object.entries({
          Before: before,
          Deposits: deposits,
          Withdrawals: withdrawals,
          After: after,
        }).map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className={label === 'After' ? 'font-semibold' : ''}>
              {formatCurrency(value, currency)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  ))
}

export default function TransferImport({ currencies, onClose, onImported }: Props) {
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<TransferPreview>()
  const [checking, setChecking] = useState(false)
  const [failure, setFailure] = useState<{ message: string; errors: ImportRowError[] }>()
  const [matchesOnly, setMatchesOnly] = useState(false)
  const matches = preview?.rows.filter((row) => row.saved_id || row.repeats_row) ?? []
  const count = (preview?.rows.length ?? 0) - matches.length

  function reset(next?: File) {
    setFile(next)
    setFailure(undefined)
    setPreview(undefined)
    setMatchesOnly(false)
  }

  async function check() {
    if (!file || checking) return
    setChecking(true)
    setFailure(undefined)
    try {
      setPreview(await previewTransfers(file))
    } catch (error) {
      setFailure({
        message: messageFrom(error, 'Could not check the CSV file.'),
        errors: rowErrorsFrom(error),
      })
    } finally {
      setChecking(false)
    }
  }

  return (
    <ReviewDialog
      title={preview ? 'Review cash transfers' : 'Import cash transfers'}
      fixedActions
      reason={false}
      action={count ? 'Confirm import (' + count + ')' : undefined}
      saveDisabled={!!preview?.errors.length}
      onClose={onClose}
      onSave={async () => {
        if (!file || !preview) return
        try {
          const { imported } = await importTransfers(file, preview.review)
          onImported(
            'Imported ' +
              formatCount(imported, 'transfer', 'transfers') +
              ' from ' +
              file.name +
              '.' +
              (matches.length
                ? ' Skipped ' + formatCount(matches.length, 'duplicate', 'duplicates') + '.'
                : ''),
          )
        } catch (error) {
          reset()
          throw error
        }
      }}
    >
      {preview && file ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 wrap-anywhere">{file.name}</p>
            <button type="button" className={TEXT_LINK} onClick={() => reset()}>
              Change file
            </button>
          </div>
          <p role="status">
            {formatCount(count, 'new transfer', 'new transfers')} · {matches.length} skipped.
            Nothing saved yet.
          </p>
          <BalanceChanges balances={preview.balances} />
          {preview.errors.length > 0 && (
            <Alert variant="error">
              <ImportErrors errors={preview.errors} />
            </Alert>
          )}
          {matches.length > 0 && (
            <Alert variant="warning">
              {count === 0 && <p>Every transfer matches an existing entry.</p>}
              PortView skips matches on date, type, currency, amount and reference. Use a different
              reference for a separate transfer.
              {count > 0 && (
                <label className="mt-2 flex min-h-8 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={matchesOnly}
                    onChange={() => setMatchesOnly(!matchesOnly)}
                  />
                  Show duplicates only
                </label>
              )}
              {matchesOnly && <p>Confirming still imports all new transfers.</p>}
            </Alert>
          )}
          <TransferRows key={String(matchesOnly)} rows={matchesOnly ? matches : preview.rows} />
        </>
      ) : (
        <>
          <p className={MUTED_TEXT}>
            Include only deposits and withdrawals. Trades, dividends and distributions already
            appear in cash activity. No money will move.
          </p>
          <div className="space-y-2 rounded-lg bg-slate-50 p-4">
            <a href="/cash-transfers-template.csv" download className={TEXT_LINK}>
              Download CSV template
            </a>
            <p>
              Use YYYY-MM-DD, deposit or withdrawal, and a positive amount with up to two decimal
              places. The reference is optional.
            </p>
            <p className="wrap-anywhere">Available currencies · {currencies.join(', ')}</p>
          </div>
          <input
            type="file"
            aria-label="Cash CSV file"
            className={FILE_INPUT}
            accept=".csv,text/csv"
            disabled={checking}
            onChange={(event) => reset(event.target.files?.[0])}
          />
          {failure && (
            <Alert variant="error">
              {failure.message}
              <ImportErrors errors={failure.errors} />
            </Alert>
          )}
          <Button onClick={check} disabled={!file || checking}>
            {checking ? 'Checking…' : 'Preview transfers'}
          </Button>
        </>
      )}
    </ReviewDialog>
  )
}
