import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import { listSecurities } from '../../api/securities'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useAuth } from '../../lib/auth'
import { formatDate } from '../../lib/format'
import { can } from '../../lib/roles'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import CashRecheck from '../dataQuality/CashRecheck'
import LedgerExport from '../imports/LedgerExport'
import LedgerHistory from '../imports/LedgerHistory'
import LedgerImport from '../imports/LedgerImport'
import { voidPayment, type Payment } from './api'
import IncomeAnalytics from './IncomeAnalytics'
import IncomeFilters from './IncomeFilters'
import NewPayment from './NewPayment'
import PaymentHistory from './PaymentHistory'
import { netCash } from './payments'
import { ALL_PAYMENTS, INCOME_VIEWS, useIncome } from './useIncome'

const action = 'inline-flex items-center justify-center gap-2 transition-none! max-sm:px-2'
type Panel = 'import' | 'record' | 'export'
type Change = 'record' | 'void' | 'batch'

export default function IncomeScreen() {
  const heading = useRef<HTMLHeadingElement>(null)
  const [notice, setNotice] = useState<{ message: string; change: Change }>()
  const [panel, setPanel] = useState<Panel>()
  const [voiding, setVoiding] = useState<Payment>()
  const { state: auth } = useAuth()
  const user = auth.status === 'signedIn' ? auth.user : null
  const editable = can(user, 'import_trades')
  const canExport = can(user, 'export_ledgers')
  const securities = useApiQuery(listSecurities)
  const choices = securities.state.status === 'loaded' ? securities.state.data : []
  const income = useIncome()
  const { view, filters, report, comparison, setView, filter, setCurrency } = income
  const analytics = view === 'Analytics'
  const year = report?.as_of.slice(0, 4) ?? filters.year

  useEffect(() => {
    if (notice?.change === 'void') heading.current?.focus()
  }, [notice])

  function openPanel(trigger: HTMLButtonElement, next: Panel) {
    trigger.focus({ preventScroll: true })
    if (next === 'import') setNotice(undefined)
    setPanel(next)
  }

  function refresh(change: Change, message: string) {
    income.setOffset(0)
    setPanel(undefined)
    setNotice({ change, message })
    income.reload()
  }

  function batchChanged(message: string) {
    setView('Payments')
    filter(ALL_PAYMENTS)
    setCurrency('')
    refresh('batch', message)
  }

  function showPayments(ticker: string) {
    setView('Payments')
    filter({ ...ALL_PAYMENTS, ticker, year })
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3 max-sm:mb-4">
        <h1 ref={heading} tabIndex={-1} className="mr-auto scroll-mt-5 text-2xl font-semibold">
          Income
        </h1>
        {user && !editable && <Badge tone="neutral">Read only</Badge>}
        {canExport && view !== 'Import history' && (
          <Button
            variant="secondary"
            className={action}
            disabled={!choices.length || income.isRefreshing || !(income.page || report)}
            aria-haspopup="dialog"
            onClick={(event) => openPanel(event.currentTarget, 'export')}
          >
            <svg
              aria-hidden="true"
              className="size-4"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10 2v11m-4-4 4 4 4-4M3 13v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
            </svg>
            Export CSV
          </Button>
        )}
        {editable && (
          <div className="flex items-center gap-2 max-sm:w-full max-sm:[&>button]:grow">
            <Button
              variant="secondary"
              className={action}
              aria-haspopup="dialog"
              disabled={!choices.length}
              onClick={(event) => openPanel(event.currentTarget, 'import')}
            >
              <svg
                aria-hidden="true"
                className="size-4"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M10 13V2m-4 4 4-4 4 4M3 12v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4" />
              </svg>
              Import CSV
            </Button>
            <Button
              className={action}
              disabled={!choices.length}
              aria-haspopup="dialog"
              onClick={(event) => openPanel(event.currentTarget, 'record')}
            >
              <svg
                aria-hidden="true"
                className="size-4"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="M10 3v14M3 10h14" />
              </svg>
              Record income
            </Button>
          </div>
        )}
      </div>
      {securities.state.status === 'error' && (
        <LoadError message={securities.state.message} onRetry={securities.reload} />
      )}
      {editable && securities.state.status === 'loaded' && !choices.length && (
        <Alert variant="info">
          Add a security in the{' '}
          <Link className={TEXT_LINK} to={ROUTES.catalogue}>
            catalogue
          </Link>{' '}
          and record its purchase before adding income.
        </Alert>
      )}
      {notice && (
        <div className="space-y-2">
          <Alert variant="success">{notice.message}</Alert>
          {notice.change === 'batch' && <CashRecheck key={notice.message} />}
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3 max-sm:mb-4 max-sm:[&>div]:w-full max-sm:[&_button]:grow max-[23rem]:[&_button]:px-1 max-[23rem]:[&_button]:text-xs">
        <ViewSwitch label="Income view" options={INCOME_VIEWS} value={view} onChange={setView} />
        {analytics && <IncomeFilters income={income} securities={choices} />}
      </div>
      {view === 'Payments' && (
        <PaymentHistory
          income={income}
          securities={choices}
          onVoid={editable ? setVoiding : undefined}
        />
      )}
      {analytics && <IncomeAnalytics income={income} onShowPayments={showPayments} />}
      {view === 'Import history' && (
        <LedgerHistory ledger="income" editable={editable} onRolledBack={batchChanged} />
      )}
      <p className={MUTED_TEXT}>
        Net payments count towards total P&amp;L on the payment date. Review changes in the{' '}
        <Link className={TEXT_LINK} to={ROUTES.trades + '#audit'}>
          audit history
        </Link>
        .
      </p>
      {panel === 'export' && canExport && (
        <LedgerExport
          ledger="income"
          securities={choices}
          ticker={filters.ticker}
          year={year}
          kind={analytics ? '' : filters.kind}
          currency={analytics ? (comparison?.currency ?? '') : filters.currency}
          asOf={report?.as_of}
          onClose={() => setPanel(undefined)}
        />
      )}
      {editable && panel === 'import' && (
        <LedgerImport
          ledger="income"
          onClose={() => setPanel(undefined)}
          onImported={batchChanged}
        />
      )}
      {editable && panel === 'record' && (
        <NewPayment
          initialTicker={filters.ticker}
          securities={choices}
          onClose={() => setPanel(undefined)}
          onSaved={(payment) => {
            if (!analytics) setView('Payments')
            filter({
              ...ALL_PAYMENTS,
              ticker: analytics && filters.ticker === payment.ticker ? filters.ticker : '',
              year: analytics ? payment.paid_on.slice(0, 4) : '',
            })
            setCurrency(payment.currency)
            refresh('record', 'Payment recorded.')
          }}
        />
      )}
      {editable && voiding && (
        <ReviewDialog
          title="Void payment"
          action="Confirm void"
          fixedActions
          onClose={() => setVoiding(undefined)}
          onSave={async (data) => {
            await voidPayment(voiding.id, String(data.get('reason')).trim())
            refresh('void', 'Payment voided. You can now enter a replacement.')
          }}
        >
          <Alert variant="warning">
            Remove the {voiding.ticker} {voiding.kind} of {netCash(voiding)} paid on{' '}
            {formatDate(voiding.paid_on)} from your totals? The original entry stays in audit
            history.
          </Alert>
        </ReviewDialog>
      )}
    </>
  )
}
