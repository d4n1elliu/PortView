import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { listCash, recordTransfer, voidTransfer } from '../api/cash'
import type { CashEntry, CashFilters } from '../api/cash'
import Alert from '../components/Alert'
import Button from '../components/Button'
import Card from '../components/Card'
import CashActivity from '../components/CashActivity'
import CashBreakdown from '../components/CashBreakdown'
import LoadError from '../components/LoadError'
import PageLayout from '../components/PageLayout'
import Pagination from '../components/Pagination'
import ReviewDialog from '../components/ReviewDialog'
import { DEFAULT_CURRENCY } from '../config'
import { useApiQuery } from '../hooks/useApiQuery'
import { useToday } from '../hooks/useToday'
import { useAuth } from '../lib/auth'
import { formatCount, formatCurrency, formatDate } from '../lib/format'
import { can } from '../lib/roles'
import { MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

const allCash = { currency: '', asOf: '', transfersOnly: false }

export default function CashPage() {
  const today = useToday()
  const [filters, setFilters] = useState<CashFilters>(allCash)
  const [offset, setOffset] = useState(0)
  const [notice, setNotice] = useState('')
  const [adding, setAdding] = useState(false)
  const [voiding, setVoiding] = useState<CashEntry>()
  const { state: auth } = useAuth()
  const operations = can(auth.status === 'signedIn' ? auth.user : null, 'import_trades')
  const load = useCallback(
    (signal: AbortSignal) => listCash(filters, offset, signal),
    [filters, offset],
  )
  const { state, reload } = useApiQuery(load)
  const data = state.status === 'loaded' ? state.data : undefined
  const currencies = data?.currencies ?? [filters.currency || DEFAULT_CURRENCY]
  const balances = data?.balances.filter(
    (b) => !filters.currency || filters.currency === b.currency,
  )
  const filtered = filters.currency || filters.asOf || filters.transfersOnly
  const editable = operations && !filters.asOf

  function filter(changes: Partial<CashFilters>) {
    setFilters({ ...filters, ...changes })
    setOffset(0)
    setNotice('')
  }

  function refresh(message: string) {
    setOffset(0)
    setNotice(message)
    reload()
  }

  return (
    <PageLayout title="Cash">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-2xl text-sm text-slate-600">
          Trades include fees on the trade date. Dividends and distributions count on the payment
          date. Record deposits and withdrawals from your statement.
        </p>
        {editable && (
          <Button disabled={!data} onClick={() => setAdding(true)}>
            Record transfer
          </Button>
        )}
      </div>
      {notice && <Alert variant="success">{notice}</Alert>}
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label>
          Currency
          <select
            value={filters.currency}
            className={TEXT_INPUT + ' mt-1 block'}
            onChange={(e) => filter({ currency: e.target.value })}
          >
            <option value="">All currencies</option>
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
            value={filters.asOf}
            className={TEXT_INPUT + ' mt-1 block'}
            onChange={(e) => filter({ asOf: e.target.value })}
          />
        </label>
        <label className="flex min-h-10 items-center gap-2">
          <input
            type="checkbox"
            checked={filters.transfersOnly}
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
      {filters.asOf && (
        <p className={MUTED_TEXT}>
          Historical view is read-only. Clear the date to return to current cash.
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
            {filters.transfersOnly && (
              <p className="px-6 pb-3 text-sm text-slate-500">
                Balances include all activity, including trades and income.
              </p>
            )}
            {data.total === 0 ? (
              <p className="px-6 pb-6 text-sm text-slate-600">
                {filtered
                  ? 'No entries match these filters.'
                  : 'No cash activity yet. Start with your opening deposit or import a trade.'}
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
      {adding && (
        <ReviewDialog
          title="Record transfer"
          action="Save transfer"
          reason={false}
          onClose={() => setAdding(false)}
          onSave={async (data) => {
            await recordTransfer(data)
            setFilters({ ...filters, currency: String(data.get('currency')) })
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
                defaultValue={filters.currency || DEFAULT_CURRENCY}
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
            {formatCurrency(Math.abs(Number(voiding.amount)), voiding.currency)} on{' '}
            {formatDate(voiding.effective_date)}? The original entry stays in audit history.
          </Alert>
        </ReviewDialog>
      )}
    </PageLayout>
  )
}
