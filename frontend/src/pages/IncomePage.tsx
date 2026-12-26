import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { listIncome, recordPayment, voidPayment } from '../api/income'
import type { Payment } from '../api/income'
import { listSecurities } from '../api/securities'
import type { Security } from '../api/types'
import Alert from '../components/Alert'
import Button from '../components/Button'
import Card from '../components/Card'
import DataTable from '../components/DataTable'
import type { Column } from '../components/DataTable'
import LoadError from '../components/LoadError'
import LoadState from '../components/LoadState'
import PageLayout from '../components/PageLayout'
import Pagination from '../components/Pagination'
import ReviewDialog from '../components/ReviewDialog'
import StatTiles from '../components/StatTiles'
import TickerLink from '../components/TickerLink'
import { useApiQuery } from '../hooks/useApiQuery'
import { useToday } from '../hooks/useToday'
import { useAuth } from '../lib/auth'
import { formatCount, formatCurrency, formatDate } from '../lib/format'
import { can } from '../lib/roles'
import { TEXT_INPUT, TEXT_LINK, MUTED_TEXT } from '../lib/styles'
import { ROUTES } from '../routes'

function NewPayment({
  securities,
  initial,
  onClose,
  onSaved,
}: {
  securities: Security[]
  initial: string
  onClose: () => void
  onSaved: () => void
}) {
  const [ticker, setTicker] = useState(initial)
  const currency = securities.find((s) => s.ticker === ticker)?.currency
  const today = useToday()
  return (
    <ReviewDialog
      title="Record income"
      action="Save payment"
      onClose={onClose}
      reason={false}
      onSave={async (data) => {
        await recordPayment(data)
        onSaved()
      }}
    >
      <p className={MUTED_TEXT}>
        Enter the total cash received after deductions. Use the amount from your statement for the
        whole position.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Security
          <select
            name="ticker"
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            required
            className={TEXT_INPUT}
          >
            <option value="">Choose a ticker</option>
            {securities.map((s) => (
              <option key={s.ticker} value={s.ticker}>
                {s.ticker} · {s.currency}
              </option>
            ))}
          </select>
        </label>
        <label>
          Payment type
          <select name="kind" className={TEXT_INPUT}>
            <option value="dividend">Dividend</option>
            <option value="distribution">Distribution</option>
          </select>
        </label>
        <label>
          Payment date
          <input
            required
            type="date"
            max={today}
            defaultValue={today}
            name="paid_on"
            className={TEXT_INPUT}
          />
        </label>
        <label>
          Net cash received{currency ? ' (' + currency + ')' : ''}
          <input
            required
            name="amount"
            type="number"
            inputMode="decimal"
            min="0.01"
            max="9999999999999999.99"
            step="0.01"
            placeholder="0.00"
            className={TEXT_INPUT}
          />
        </label>
      </div>
    </ReviewDialog>
  )
}

const COLUMNS: Column<Payment>[] = [
  { header: 'Ticker', render: (p) => <TickerLink ticker={p.ticker} /> },
  { header: 'Paid on', className: 'whitespace-nowrap', render: (p) => formatDate(p.paid_on) },
  { header: 'Type', className: 'capitalize', render: (p) => p.kind },
  { header: 'Recorded by', render: (p) => p.recorded_by },
  {
    header: 'Net cash',
    align: 'right',
    render: (p) => p.currency + ' ' + formatCurrency(p.amount, p.currency),
  },
]

export default function IncomePage() {
  const [ticker, setTicker] = useState('')
  const [year, setYear] = useState('')
  const [offset, setOffset] = useState(0)
  const [notice, setNotice] = useState('')
  const [adding, setAdding] = useState(false)
  const [voiding, setVoiding] = useState<Payment>()
  const { state: auth } = useAuth()
  const operations = can(auth.status === 'signedIn' ? auth.user : null, 'import_trades')
  const securities = useApiQuery(listSecurities)
  const choices = securities.state.status === 'loaded' ? securities.state.data : []
  const load = useCallback(
    (signal: AbortSignal) => listIncome(ticker, year, offset, signal),
    [ticker, year, offset],
  )
  const { state, reload } = useApiQuery(load)
  const years = state.status === 'loaded' ? state.data.years.map(String) : []
  if (year && !years.includes(year)) years.unshift(year)
  const columns = [...COLUMNS]
  if (operations)
    columns.push({
      header: 'Action',
      render: (p) => (
        <button
          type="button"
          className={TEXT_LINK}
          aria-label={'Void ' + p.ticker + ' payment ' + p.id}
          onClick={() => setVoiding(p)}
        >
          Void
        </button>
      ),
    })
  function refresh(message: string) {
    setOffset(0)
    setNotice(message)
    reload()
  }
  return (
    <PageLayout title="Income">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-2xl text-sm text-slate-600">
          Cash dividends and distributions count towards Total P&amp;L on the payment date. Select
          Total return on the Dashboard to see their effect on performance.
        </p>
        {operations && (
          <Button onClick={() => setAdding(true)} disabled={!choices.length}>
            Record income
          </Button>
        )}
      </div>
      {securities.state.status === 'error' && (
        <LoadError message={securities.state.message} onRetry={securities.reload} />
      )}
      {notice && <Alert variant="success">{notice}</Alert>}
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label>
          Ticker
          <select
            value={ticker}
            className={TEXT_INPUT + ' mt-1 block'}
            onChange={(e) => {
              setTicker(e.target.value)
              setOffset(0)
            }}
          >
            <option value="">All tickers</option>
            {choices.map((s) => (
              <option key={s.ticker}>{s.ticker}</option>
            ))}
          </select>
        </label>
        <label>
          Calendar year
          <select
            className={TEXT_INPUT + ' mt-1 block'}
            value={year}
            onChange={(e) => {
              setYear(e.target.value)
              setOffset(0)
            }}
          >
            <option value="">All years</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        {(ticker || year) && (
          <Button
            variant="secondary"
            onClick={() => {
              setYear('')
              setTicker('')
              setOffset(0)
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading income…"
        emptyText={ticker || year ? 'No payments match these filters.' : 'No income recorded yet.'}
        isEmpty={(data) => data.total === 0}
      >
        {(data) => (
          <>
            {data.totals.map((t) => (
              <StatTiles
                key={t.currency}
                stats={[
                  {
                    label: 'Dividends (' + t.currency + ')',
                    value: formatCurrency(t.dividends, t.currency),
                  },
                  {
                    label: 'Distributions (' + t.currency + ')',
                    value: formatCurrency(t.distributions, t.currency),
                  },
                  {
                    label: 'Total income (' + t.currency + ')',
                    value: formatCurrency(t.total, t.currency),
                  },
                ]}
              />
            ))}
            <Card
              title="Payment history"
              aside={formatCount(data.total, 'payment', 'payments')}
              padded={false}
            >
              <DataTable columns={columns} rows={data.items} getRowKey={(p) => p.id} />
              <Pagination
                total={data.total}
                offset={offset}
                pageSize={data.limit}
                onChange={setOffset}
              />
            </Card>
          </>
        )}
      </LoadState>
      <p className={MUTED_TEXT}>
        Payment changes are recorded in the{' '}
        <Link className={TEXT_LINK} to={ROUTES.trades + '#audit'}>
          audit history
        </Link>
        .
      </p>
      {adding && (
        <NewPayment
          initial={ticker}
          securities={choices}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setTicker('')
            setYear('')
            refresh('Payment recorded.')
          }}
        />
      )}
      {voiding && (
        <ReviewDialog
          title="Void payment"
          action="Confirm void"
          onClose={() => setVoiding(undefined)}
          onSave={async (data) => {
            await voidPayment(voiding.id, String(data.get('reason')))
            refresh('Payment voided. You can now enter a replacement.')
          }}
        >
          <Alert variant="warning">
            Remove the {voiding.ticker} {voiding.kind} of{' '}
            {formatCurrency(voiding.amount, voiding.currency)} paid on {formatDate(voiding.paid_on)}{' '}
            from your totals? The original entry stays in audit history.
          </Alert>
        </ReviewDialog>
      )}
    </PageLayout>
  )
}
