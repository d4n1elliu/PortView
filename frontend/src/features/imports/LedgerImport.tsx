import { useId, useState } from 'react'

import { messageFrom } from '../../api/client'
import { rowErrorsFrom } from '../../api/imports'
import type { ImportRowError } from '../../api/types'
import ImportErrors from '../../components/ImportErrors'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import { CSV_PREVIEW_NOTICE } from '../../config'
import { formatCount, formatCurrency } from '../../lib/format'
import { ACTION_BUTTON, FILE_INPUT, MUTED_TEXT } from '../../lib/styles'
import { confirmFile, previewFile, type Preview } from './api'
import ImportRows from './ImportRows'
import { ledgerLabels } from './labels'

type Props = (
  { ledger: 'cash'; currencies: string[] } | { ledger: 'income'; currencies?: never }
) & {
  onClose: () => void
  onImported: (message: string) => void
}

function Impact({ preview }: { preview: Preview }) {
  const cash = 'balances' in preview
  const totals = cash ? preview.balances : preview.totals
  return totals.map((row) => {
    const values =
      'before' in row
        ? {
            Before: row.before,
            Deposits: row.deposits,
            Withdrawals: row.withdrawals,
            After: row.after,
          }
        : { Dividends: row.dividends, Distributions: row.distributions, 'Net income': row.total }
    return (
      <section key={row.currency} className="rounded-lg bg-slate-50 p-4">
        <h3 className="mb-2 font-semibold">
          {row.currency} {cash ? 'cash' : 'income to add'}
        </h3>
        <dl
          className={
            'grid grid-cols-2 gap-3 wrap-anywhere tabular-nums ' +
            (cash ? 'sm:grid-cols-4' : 'sm:grid-cols-3')
          }
        >
          {Object.entries(values).map(([label, value]) => (
            <div key={label} className={label === 'Net income' ? 'max-sm:col-span-2' : undefined}>
              <dt className="text-xs text-slate-600">{label}</dt>
              <dd className={label === 'After' || label === 'Net income' ? 'font-semibold' : ''}>
                {formatCurrency(value, row.currency)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    )
  })
}

export default function LedgerImport({ ledger, currencies, onClose, onImported }: Props) {
  const notice = useId()
  const { name, unit, list, template, help, columns, matches: matchRule } = ledgerLabels[ledger]
  const plural = unit + 's'
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<Preview>()
  const [checking, setChecking] = useState(false)
  const [failure, setFailure] = useState<{ message: string; errors: ImportRowError[] }>()
  const [matchesOnly, setMatchesOnly] = useState(false)
  const matches = preview?.rows.filter((row) => row.saved_id || row.repeats_row) ?? []
  const errors = preview && 'errors' in preview ? preview.errors : []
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
      setPreview(await previewFile(ledger, file))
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
      title={(preview ? 'Review ' : 'Import ') + ledger + ' ' + plural}
      fixedActions
      reason={false}
      action={count ? 'Confirm import (' + count + ')' : undefined}
      saveDisabled={errors.length > 0}
      onClose={onClose}
      onSave={async () => {
        if (!file || !preview) return
        try {
          const { imported } = await confirmFile(ledger, file, preview.review)
          onImported(
            'Imported ' +
              formatCount(imported, unit, plural) +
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
            <button type="button" className={ACTION_BUTTON} onClick={() => reset()}>
              Change file
            </button>
          </div>
          <p role="status">
            {formatCount(count, 'new ' + unit, 'new ' + plural)} · {matches.length} skipped. Nothing
            saved yet.
          </p>
          <Impact preview={preview} />
          {errors.length > 0 && (
            <Alert variant="error">
              <ImportErrors errors={errors} />
            </Alert>
          )}
          {matches.length > 0 && (
            <Alert variant="warning">
              {count === 0 && <p>Every {unit} matches an existing entry.</p>}
              {matchRule}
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
              {matchesOnly && <p>Confirming still imports all new {plural}.</p>}
            </Alert>
          )}
          <ImportRows
            label={list}
            key={String(matchesOnly)}
            rows={matchesOnly ? matches : preview.rows}
          />
        </>
      ) : (
        <>
          <p className={MUTED_TEXT}>{help}</p>
          <div className="space-y-2 rounded-lg bg-slate-50 p-4">
            <a href={template} download className={ACTION_BUTTON}>
              Download CSV template
            </a>
            <p>{columns}</p>
            {currencies && (
              <p className="wrap-anywhere">Available currencies · {currencies.join(', ')}</p>
            )}
          </div>
          <p id={notice} className={MUTED_TEXT}>
            {CSV_PREVIEW_NOTICE}
          </p>
          <input
            type="file"
            aria-describedby={notice}
            aria-label={name + ' CSV file'}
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
            {checking ? 'Checking…' : 'Preview ' + plural}
          </Button>
        </>
      )}
    </ReviewDialog>
  )
}
