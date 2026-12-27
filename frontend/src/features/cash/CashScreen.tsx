import { useCallback, useState } from 'react'
import { Link, useLocation } from 'react-router'

import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import { DEFAULT_CURRENCY } from '../../config'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useCurrencyParam } from '../../hooks/useCurrencyParam'
import { useToday } from '../../hooks/useToday'
import { useAuth } from '../../lib/auth'
import { formatCount, formatCurrency, formatDate } from '../../lib/format'
import { can } from '../../lib/roles'
import { MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import { reviewTarget } from '../dataQuality/review'
import { listCash, recordTransfer, voidTransfer } from './api'
import type { CashEntry, CashFilters } from './api'
import CashActivity from './CashActivity'
import CashBreakdown from './CashBreakdown'
import CashImportHistory from './CashImportHistory'
import CashRecheck from './CashRecheck'
import TransferImport from './TransferImport'

const allCash = { currency: '', asOf: '', transfersOnly: false }

export default function CashScreen() {
  const today = useToday()
  const { state: origin } = useLocation()
  const [currency, setCurrency] = useCurrencyParam('')
  const [asOf, setAsOf] = useState(() => reviewTarget(origin).cashDate ?? '')
  const [transfersOnly, setTransfersOnly] = useState(false)
  const [offset, setOffset] = useState(0)
  const [notice, setNotice] = useState<{ message: string; recheck: boolean }>()
  const [panel, setPanel] = useState<'record' | 'import' | 'history'>()
  const [voiding, setVoiding] = useState<CashEntry>()
  const { state: auth } = useAuth()
  const operations = can(auth.status === 'signedIn' ? auth.user : null, 'import_trades')
  const load = useCallback(
    (signal: AbortSignal) => listCash({ currency, asOf, transfersOnly }, offset, signal),
    [currency, asOf, transfersOnly, offset],
  )
  const { state, reload } = useApiQuery(load)
  const data = state.status === 'loaded' ? state.data : undefined
  const currencies = data?.currencies ?? [currency || DEFAULT_CURRENCY]
  const balances = data?.balances.filter((b) => !currency || currency === b.currency)
  const filtered = currency || asOf || transfersOnly
  const unknownCurrency = data && currency && !data.currencies.includes(currency)
  const editable = operations && !asOf && !unknownCurrency

  function filter(changes: Partial<CashFilters>) {
    if (changes.currency !== undefined) setCurrency(changes.currency)
    if (changes.asOf !== undefined) setAsOf(changes.asOf)
    if (changes.transfersOnly !== undefined) setTransfersOnly(changes.transfersOnly)
    setOffset(0)
    setNotice(undefined)
    setPanel(undefined)
  }

  function refresh(message: string, recheck = false) {
    setOffset(0)
    setNotice({ message, recheck })
    setPanel(undefined)
    reload()
  }

  function batchChanged(message: string) {
    setCurrency('')
    setTransfersOnly(false)
    refresh(message, true)
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-2xl text-sm text-slate-600">
          Trades include fees on the trade date. Dividends and distributions count on the payment
          date.{' '}
          {operations
            ? 'Record deposits and withdrawals from your statement.'
            : 'Check deposits and withdrawals against your statement.'}
        </p>
        {!asOf && !unknownCurrency && (
          <div className={editable ? 'grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto' : ''}>
            <Button
              variant="secondary"
              className="max-sm:px-2"
              aria-expanded={panel === 'history'}
              onClick={() => setPanel(panel === 'history' ? undefined : 'history')}
            >
              Import history
            </Button>
            {editable && (
              <>
                <Button
                  variant="secondary"
                  className="max-sm:px-2"
                  disabled={!data}
                  onClick={() => {
                    setNotice(undefined)
                    setPanel('import')
                  }}
                >
                  Import CSV
                </Button>
                <Button
                  className="max-sm:col-span-2"
                  disabled={!data}
                  onClick={() => setPanel('record')}
                >
                  Record transfer
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {notice && (
        <div className="space-y-2">
          <Alert variant="success">{notice.message}</Alert>
          {notice.recheck && <CashRecheck key={notice.message} />}
        </div>
      )}
      {panel === 'history' && !asOf && (
        <CashImportHistory editable={editable && !!data} onRolledBack={batchChanged} />
      )}
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label>
          Currency
          <select
            value={currency}
            className={TEXT_INPUT + ' mt-1 block'}
            onChange={(e) => filter({ currency: e.target.value })}
          >
            <option value="">All currencies</option>
            {unknownCurrency && <option value={currency}>{currency} (unavailable)</option>}
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          As of
          <input
            type="date"
            max={today}
            value={asOf}
            className={TEXT_INPUT + ' mt-1 block'}
            onChange={(e) => filter({ asOf: e.target.value })}
          />
        </label>
        <label className="flex min-h-10 items-center gap-2">
          <input
            type="checkbox"
            checked={transfersOnly}
            onChange={(e) => filter({ transfersOnly: e.target.checked })}
          />
          Transfers only
        </label>
        {filtered && (
          <Button variant="secondary" onClick={() => filter(allCash)}>
            Clear filters
          </Button>
        )}
      </div>
      {asOf && (
        <p className={MUTED_TEXT}>
          Historical view is read-only.{' '}
          {origin?.fromQuality ? (
            <button className={TEXT_LINK} type="button" onClick={() => filter({ asOf: '' })}>
              Show current cash
            </button>
          ) : (
            'Clear the date to return to current cash.'
          )}
        </p>
      )}
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading cash…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {data && (
        <>
          {balances?.map((totals) => (
            <CashBreakdown key={totals.currency} totals={totals} asOf={data.as_of} />
          ))}
          <Card
            title="Cash activity"
            padded={false}
            aside={formatCount(data.total, 'entry', 'entries')}
          >
            {transfersOnly && (
              <p className="px-6 pb-3 text-sm text-slate-500">
                Balances include all activity, including trades and income.
              </p>
            )}
            {data.total === 0 ? (
              <p className="px-6 pb-6 text-sm text-slate-600">
                {filtered
                  ? 'No entries match these filters.'
                  : operations
                    ? 'No cash activity yet. Start with your opening deposit, then record or import trades.'
                    : 'No cash activity yet. Ask Operations to check the opening deposit.'}
              </p>
            ) : (
              <>
                <CashActivity entries={data.items} onVoid={editable ? setVoiding : undefined} />
                <Pagination
                  total={data.total}
                  offset={offset}
                  pageSize={data.limit}
                  onChange={setOffset}
                />
              </>
            )}
          </Card>
        </>
      )}
      <p className={MUTED_TEXT}>
        Review transfer changes in the{' '}
        <Link className={TEXT_LINK} to={ROUTES.trades + '#audit'}>
          audit history
        </Link>
        .
      </p>
      {panel === 'import' && editable && (
        <TransferImport
          currencies={currencies}
          onClose={() => setPanel(undefined)}
          onImported={batchChanged}
        />
      )}
      {panel === 'record' && editable && (
        <ReviewDialog
          title="Record transfer"
          action="Save transfer"
          reason={false}
          onClose={() => setPanel(undefined)}
          onSave={async (data) => {
            const transfer = await recordTransfer(data)
            setCurrency(transfer.currency)
            refresh('Transfer recorded.')
          }}
        >
          <p className={MUTED_TEXT}>
            This records an existing transaction. No money will move. Trades and income appear
            automatically.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              Transfer type
              <select className={TEXT_INPUT} name="kind">
                <option value="deposit">Deposit</option>
                <option value="withdrawal">Withdrawal</option>
              </select>
            </label>
            <label>
              Transfer currency
              <select
                className={TEXT_INPUT}
                name="currency"
                defaultValue={currency || DEFAULT_CURRENCY}
              >
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Transfer date
              <input
                className={TEXT_INPUT}
                name="effective_date"
                type="date"
                required
                defaultValue={data?.as_of ?? today}
                max={data?.as_of ?? today}
              />
            </label>
            <label>
              Amount
              <input
                className={TEXT_INPUT}
                name="amount"
                type="number"
                inputMode="decimal"
                required
                min="0.01"
                step="0.01"
                max="9999999999999999.99"
                placeholder="0.00"
              />
            </label>
          </div>
          <label className="block">
            Reference (optional)
            <input
              className={TEXT_INPUT}
              name="reference"
              maxLength={100}
              placeholder="e.g. Opening deposit"
            />
          </label>
        </ReviewDialog>
      )}
      {voiding && (
        <ReviewDialog
          title="Void transfer"
          action="Confirm void"
          onClose={() => setVoiding(undefined)}
          onSave={async (data) => {
            await voidTransfer(voiding.id, String(data.get('reason')))
            refresh('Transfer voided. You can now enter a replacement.')
          }}
        >
          <Alert variant="warning">
            Remove the {voiding.currency} {voiding.kind} of{' '}
            {formatCurrency(voiding.amount.replace(/^-/, ''), voiding.currency)} on{' '}
            {formatDate(voiding.effective_date)}? The original entry stays in audit history.
          </Alert>
        </ReviewDialog>
      )}
    </>
  )
}
