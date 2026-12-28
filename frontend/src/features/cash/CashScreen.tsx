import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import LoadError from '../../components/ui/LoadError'
import { DEFAULT_CURRENCY } from '../../config'
import { useAuth } from '../../lib/auth'
import { formatCurrency, formatDate } from '../../lib/format'
import { can } from '../../lib/roles'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import CashRecheck from '../dataQuality/CashRecheck'
import LedgerActions, { type LedgerPanel } from '../imports/LedgerActions'
import LedgerExport from '../imports/LedgerExport'
import LedgerHistory from '../imports/LedgerHistory'
import LedgerImport from '../imports/LedgerImport'
import { voidTransfer, type CashEntry } from './api'
import BalanceHistory from './BalanceHistory'
import CashActivity from './CashActivity'
import CashBreakdown from './CashBreakdown'
import CashControls from './CashControls'
import NewTransfer from './NewTransfer'
import { useCash } from './useCash'

export default function CashScreen() {
  const heading = useRef<HTMLHeadingElement>(null)
  const [panel, setPanel] = useState<LedgerPanel>()
  const [voiding, setVoiding] = useState<CashEntry>()
  const { state: auth } = useAuth()
  const user = auth.status === 'signedIn' ? auth.user : null
  const cash = useCash()
  const {
    view,
    filters,
    filter,
    page,
    report,
    currencies,
    unknownCurrency,
    isRefreshing,
    notice,
    refresh,
  } = cash
  const { kind, asOf, dateFrom } = filters
  const backToHistory = cash.view === 'Activity' && cash.backToHistory
  const through = report?.as_of ?? page?.as_of
  const editable = can(user, 'import_trades') && !asOf && !unknownCurrency
  const canExport = can(user, 'export_ledgers') && !unknownCurrency && view !== 'Import history'
  const busy = isRefreshing || !through
  const code = report?.closing.currency ?? filters.currency
  const transferKind =
    view === 'Activity' && (kind === 'deposit' || kind === 'withdrawal') ? kind : ''

  useEffect(() => {
    if (notice?.change === 'void') heading.current?.focus()
  }, [notice])

  function focusHeading() {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView?.({ block: 'start' })
  }

  function showActivity(currency: string, date: string, from = '') {
    filter(
      { currency, asOf: date, dateFrom: from, kind: '' },
      { view: 'Activity', backToHistory: report ? { ...filters, currency } : undefined },
    )
    focusHeading()
  }

  function showHistory(currency: string) {
    filter({ currency }, { view: 'Balance history' })
    focusHeading()
  }

  function batchChanged(message: string) {
    setPanel(undefined)
    refresh('batch', message)
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3 max-sm:mb-4">
        <h1 ref={heading} tabIndex={-1} className="mr-auto scroll-mt-5 text-2xl font-semibold">
          Cash
        </h1>
        {user && !editable && <Badge tone="neutral">Read only</Badge>}
        <LedgerActions
          editable={editable}
          canExport={canExport}
          disabled={busy}
          recordLabel="Record transfer"
          onChange={(next) => {
            if (next === 'import') cash.setNotice(undefined)
            setPanel(next)
          }}
        />
      </div>
      {notice && (
        <div className="space-y-2">
          <Alert variant="success">{notice.message}</Alert>
          {notice.change === 'batch' && <CashRecheck key={notice.message} />}
        </div>
      )}
      <CashControls cash={cash} />
      {asOf && (
        <Alert variant="info">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="mr-auto">Historical view is read-only.</span>
            {backToHistory && (
              <button
                type="button"
                className={TEXT_LINK + ' max-sm:min-h-11'}
                onClick={() => {
                  filter(backToHistory, { view: 'Balance history', selectedDay: dateFrom })
                  focusHeading()
                }}
              >
                Back to balance history
              </button>
            )}
            <button
              className={TEXT_LINK + ' max-sm:min-h-11'}
              type="button"
              onClick={() => {
                filter({ asOf: '', dateFrom: '' })
                focusHeading()
              }}
            >
              Show current cash
            </button>
          </div>
        </Alert>
      )}
      {cash.error && <LoadError message={cash.error} onRetry={cash.reload} />}
      {view === 'Import history' ? (
        <LedgerHistory ledger="cash" editable={editable && !busy} onRolledBack={batchChanged} />
      ) : cash.invalidRange ? (
        <Alert variant="error">{cash.invalidRange}</Alert>
      ) : view === 'Activity' && page ? (
        <>
          <CashBreakdown cash={cash} page={page} onReview={showActivity} onHistory={showHistory} />
          <CashActivity cash={cash} page={page} onVoid={editable ? setVoiding : undefined} />
        </>
      ) : report ? (
        <BalanceHistory cash={cash} report={report} onReview={showActivity} />
      ) : (
        !cash.error && (
          <p role="status" className={MUTED_TEXT}>
            Loading cash…
          </p>
        )
      )}
      <p className={MUTED_TEXT}>
        Trades include fees on the trade date. Income counts on the payment date. Review transfer
        changes in the{' '}
        <Link className={TEXT_LINK} to={ROUTES.trades + '#audit'}>
          audit history
        </Link>
        .
      </p>
      {panel === 'export' && canExport && through && (
        <LedgerExport
          ledger="cash"
          currencies={currencies}
          currency={code}
          asOf={through}
          dateFrom={dateFrom}
          kind={transferKind}
          onClose={() => setPanel(undefined)}
        />
      )}
      {panel === 'import' && editable && (
        <LedgerImport
          ledger="cash"
          currencies={currencies}
          onClose={() => setPanel(undefined)}
          onImported={batchChanged}
        />
      )}
      {panel === 'record' && editable && through && (
        <NewTransfer
          currency={code || DEFAULT_CURRENCY}
          currencies={currencies}
          kind={transferKind || 'deposit'}
          asOf={through}
          onClose={() => setPanel(undefined)}
          onSaved={(currency) => refresh('record', 'Transfer recorded.', currency)}
        />
      )}
      {voiding && editable && (
        <ReviewDialog
          title="Void transfer"
          action="Confirm void"
          fixedActions
          onClose={() => setVoiding(undefined)}
          onSave={async (data) => {
            await voidTransfer(voiding.id, String(data.get('reason')).trim())
            refresh('void', 'Transfer voided. You can now enter a replacement.')
          }}
        >
          <Alert variant="warning">
            Remove the {voiding.currency} {voiding.kind} of{' '}
            {formatCurrency(voiding.amount.replace(/^-/, ''), voiding.currency)} on{' '}
            {formatDate(voiding.effective_date)}? The original entry stays in audit history.
          </Alert>
          {voiding.reference && <p className="wrap-anywhere font-medium">{voiding.reference}</p>}
        </ReviewDialog>
      )}
    </>
  )
}
