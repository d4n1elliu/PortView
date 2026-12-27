import { useCallback, useState } from 'react'
import { Link } from 'react-router'

import { listSecurities } from '../../api/securities'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import LoadState from '../../components/ui/LoadState'
import ReviewDialog from '../../components/ReviewDialog'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useAuth } from '../../lib/auth'
import { formatCurrency, formatDate } from '../../lib/format'
import { can } from '../../lib/roles'
import { MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import CashRecheck from '../dataQuality/CashRecheck'
import LedgerActions, { type LedgerPanel } from '../imports/LedgerActions'
import LedgerExport from '../imports/LedgerExport'
import LedgerHistory from '../imports/LedgerHistory'
import LedgerImport from '../imports/LedgerImport'
import { getIncomeAnalytics, listIncome, voidPayment } from './api'
import type { IncomePage, IncomeReport, Payment } from './api'
import IncomeAnalytics from './IncomeAnalytics'
import NewPayment from './NewPayment'
import PaymentHistory from './PaymentHistory'

export default function IncomeScreen() {
  const [view, setView] = useState<'Payments' | 'Analytics'>('Payments')
  const analytics = view === 'Analytics'
  const [ticker, setTicker] = useState('')
  const [currency, setCurrency] = useState('')
  const [year, setYear] = useState('')
  const [offset, setOffset] = useState(0)
  const [notice, setNotice] = useState<{ message: string; recheck: boolean }>()
  const [panel, setPanel] = useState<LedgerPanel>()
  const [voiding, setVoiding] = useState<Payment>()
  const { state: auth } = useAuth()
  const user = auth.status === 'signedIn' ? auth.user : null
  const canManagePayments = can(user, 'import_trades')
  const canExport = can(user, 'export_ledgers')
  const securities = useApiQuery(listSecurities)
  const choices = securities.state.status === 'loaded' ? securities.state.data : []
  const load = useCallback(
    (signal: AbortSignal) =>
      analytics
        ? getIncomeAnalytics(ticker, year, signal)
        : listIncome(ticker, year, offset, signal),
    [analytics, ticker, year, offset],
  )
  const { state, reload } = useApiQuery<IncomePage | IncomeReport>(load)
  const years = state.status === 'loaded' ? state.data.years.map(String) : []
  if (year && !years.includes(year)) years.unshift(year)
  const report = state.status === 'loaded' && 'currencies' in state.data ? state.data : undefined
  const selectedYear = report?.as_of.slice(0, 4) ?? year
  const comparison =
    report?.currencies.find((c) => c.currency === currency) ?? report?.currencies[0]

  function refresh(message: string, recheck = false) {
    setOffset(0)
    setPanel(undefined)
    setNotice({ message, recheck })
    reload()
  }

  function batchChanged(message: string) {
    setView('Payments')
    setTicker('')
    setCurrency('')
    setYear('')
    refresh(message, true)
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-2xl text-sm text-slate-600">
          Cash dividends and distributions count towards Total P&amp;L on the payment date. Select
          Total return on the Dashboard to see their effect on performance.
        </p>
        <LedgerActions
          editable={canManagePayments}
          canExport={canExport}
          disabled={!choices.length}
          exportDisabled={!choices.length || state.status !== 'loaded'}
          panel={panel}
          recordLabel="Record income"
          onChange={(next) => {
            if (next === 'import') setNotice(undefined)
            setPanel(next)
          }}
        />
      </div>
      {securities.state.status === 'error' && (
        <LoadError message={securities.state.message} onRetry={securities.reload} />
      )}
      {notice && (
        <div className="space-y-2">
          <Alert variant="success">{notice.message}</Alert>
          {notice.recheck && <CashRecheck key={notice.message} />}
        </div>
      )}
      {panel === 'history' && (
        <LedgerHistory ledger="income" editable={canManagePayments} onRolledBack={batchChanged} />
      )}
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <ViewSwitch
          label="Income view"
          options={['Payments', 'Analytics'] as const}
          value={view}
          onChange={(next) => {
            if (next !== view) {
              setView(next)
              setOffset(0)
            }
          }}
        />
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
            value={selectedYear}
            onChange={(e) => {
              setYear(e.target.value)
              setOffset(0)
            }}
          >
            {!analytics && <option value="">All years</option>}
            {analytics && !years.length && <option value="">Current year</option>}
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
        emptyText={
          analytics
            ? 'No payments recorded for these dates in either year. Try another year or ticker, or check Payments.'
            : ticker || year
              ? 'No payments match these filters.'
              : 'No income recorded yet.'
        }
        isEmpty={(data) => ('currencies' in data ? !data.currencies.length : data.total === 0)}
      >
        {(data) =>
          'currencies' in data ? (
            comparison && (
              <IncomeAnalytics
                report={data}
                comparison={comparison}
                onCurrencyChange={setCurrency}
              />
            )
          ) : (
            <PaymentHistory
              page={data}
              onPageChange={setOffset}
              onVoid={canManagePayments ? setVoiding : undefined}
            />
          )
        }
      </LoadState>
      <p className={MUTED_TEXT}>
        Payment changes are recorded in the{' '}
        <Link className={TEXT_LINK} to={ROUTES.trades + '#audit'}>
          audit history
        </Link>
        .
      </p>
      {panel === 'export' && canExport && (
        <LedgerExport
          ledger="income"
          securities={choices}
          ticker={ticker}
          year={selectedYear}
          currency={comparison?.currency ?? ''}
          asOf={report?.as_of}
          onClose={() => setPanel(undefined)}
        />
      )}
      {canManagePayments && panel === 'import' && (
        <LedgerImport
          ledger="income"
          onClose={() => setPanel(undefined)}
          onImported={batchChanged}
        />
      )}
      {canManagePayments && panel === 'record' && (
        <NewPayment
          initialTicker={ticker}
          securities={choices}
          onClose={() => setPanel(undefined)}
          onSaved={(payment) => {
            if (!analytics || ticker !== payment.ticker) setTicker('')
            setCurrency(payment.currency)
            setYear(analytics ? payment.paid_on.slice(0, 4) : '')
            refresh('Payment recorded.')
          }}
        />
      )}
      {canManagePayments && voiding && (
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
    </>
  )
}
