import { useRef, useState } from 'react'

import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { listSecurities } from '../api/securities'
import { voidTrade } from '../api/trades'
import type { Trade } from '../api/types'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import CorporateActions from '../components/CorporateActions'
import ImportHistory from '../components/ImportHistory'
import LedgerActivity from '../components/LedgerActivity'
import LoadError from '../components/ui/LoadError'
import ReviewDialog from '../components/ReviewDialog'
import TradeCorrection, { TradeSummary } from '../components/TradeCorrection'
import TradeEntry from '../components/TradeEntry'
import TradeImport from '../components/TradeImport'
import type { SavedView } from '../features/savedViews/api'
import SavedViewPage from '../features/savedViews/SavedViewPage'
import TradeLedger from '../features/trades/TradeLedger'
import { useTradeLedger } from '../features/trades/useTradeLedger'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { can } from '../lib/roles'
import { FOCUS_OUTLINE, TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

const sections = ['Ledger', 'Import history', 'Corporate actions', 'Audit history'] as const
type Section = (typeof sections)[number]

function TradesPage() {
  return <SavedViewPage page="trades">{(view) => <Trades view={view} />}</SavedViewPage>
}

function Trades({ view }: { view?: SavedView }) {
  const { hash, search, state: origin } = useLocation()
  const navigate = useNavigate()
  const [section, setSection] = useState<Section>('Ledger')
  const active = hash === '#audit' ? 'Audit history' : section
  const ledger = useTradeLedger({ view })
  const importButton = useRef<HTMLButtonElement>(null)
  const [importing, setImporting] = useState(false)
  const [editing, setEditing] = useState<Trade>()
  const [adding, setAdding] = useState(false)
  const [params, setParams] = useSearchParams()
  const requested = view ? '' : (params.get('record') ?? '')
  const [voiding, setVoiding] = useState<Trade>()
  const [notice, setNotice] = useState('')
  const { state: catalogue, reload: reloadCatalogue } = useApiQuery(listSecurities)
  const securities = catalogue.status === 'loaded' ? catalogue.data : []
  const tickers = securities.map((security) => security.ticker)
  const initialTicker = tickers.includes(requested) ? requested : ''
  const { state: auth } = useAuth()

  const user = auth.status === 'signedIn' ? auth.user : null
  const canImport = can(user, 'import_trades')
  const canExport = can(user, 'export_trades')

  function openSection(next: Section) {
    setSection(next)
    if (hash === '#audit' && next !== 'Audit history') {
      navigate({ search, hash: '' }, { replace: true, state: origin })
    }
  }

  function refresh(message: string) {
    setNotice(message)
    ledger.refresh()
    openSection('Ledger')
  }

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Trades</h1>
        {user && !canImport && <Badge tone="neutral">Read only</Badge>}
        <Link to={ROUTES.catalogue} className={TEXT_LINK + ' text-sm'}>
          Security catalogue
        </Link>
        {canImport && (
          <div className="flex items-center gap-2 max-sm:w-full max-sm:[&>button]:grow">
            <Button
              ref={importButton}
              variant="secondary"
              aria-expanded={importing}
              aria-controls="trade-import"
              className="inline-flex items-center justify-center gap-2 max-sm:px-2"
              onClick={() => {
                setNotice('')
                setImporting(!importing)
              }}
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
              {importing ? 'Close import' : 'Import CSV'}
            </Button>
            <Button
              className="inline-flex items-center justify-center gap-2 max-sm:px-2"
              disabled={!securities.length}
              aria-haspopup="dialog"
              onClick={() => setAdding(true)}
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
              Record trade
            </Button>
          </div>
        )}
      </div>
      {catalogue.status === 'error' && (
        <LoadError message={catalogue.message} onRetry={reloadCatalogue} />
      )}
      {canImport && catalogue.status === 'loaded' && !securities.length && (
        <Alert variant="info">
          The security catalogue is empty. Add securities before recording trades.
        </Alert>
      )}
      {notice && <Alert variant="success">{notice}</Alert>}
      {canImport && (
        <div id="trade-import" hidden={!importing}>
          <TradeImport
            tickers={tickers}
            onImported={(message) => {
              setImporting(false)
              refresh(message)
              importButton.current?.focus()
            }}
          />
        </div>
      )}
      <div
        role="group"
        aria-label="Trade sections"
        className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm font-medium sm:inline-flex"
      >
        {sections.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={active === name}
            onClick={() => openSection(name)}
            className={
              FOCUS_OUTLINE +
              ' min-w-0 rounded-md px-1 py-1.5 text-slate-600 hover:text-slate-900 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm max-sm:min-h-11 sm:px-3'
            }
          >
            {name}
          </button>
        ))}
      </div>
      {active === 'Ledger' && (
        <TradeLedger
          ledger={ledger}
          tickers={tickers}
          canExport={canExport}
          actions={
            canImport
              ? { correct: setEditing, void: setVoiding, disabled: ledger.isRefreshing }
              : undefined
          }
        />
      )}
      {active === 'Import history' && (
        <ImportHistory
          canImport={canImport}
          onRolledBack={() => refresh('Import rolled back. Portfolio figures have been updated.')}
        />
      )}
      {active === 'Corporate actions' && <CorporateActions tickers={tickers} />}
      {active === 'Audit history' && <LedgerActivity />}
      {canImport && (adding || initialTicker) && (
        <TradeEntry
          initialTicker={initialTicker}
          securities={securities}
          onClose={() => {
            setAdding(false)
            if (requested) setParams({}, { replace: true })
          }}
          onSaved={(trade) =>
            refresh(`${trade.ticker} trade #${trade.id} recorded. See audit history for details.`)
          }
        />
      )}
      {canImport && voiding && (
        <ReviewDialog
          title={'Void trade #' + voiding.id}
          fixedActions
          action="Void trade"
          onClose={() => setVoiding(undefined)}
          onSave={async (data) => {
            await voidTrade(voiding, String(data.get('reason')).trim())
            refresh(`Trade #${voiding.id} voided. See audit history for details.`)
          }}
        >
          <TradeSummary trade={voiding} />
          <Alert variant="warning">
            This removes the trade from holdings, cash and performance calculations. The original
            details and your reason stay in audit history.
          </Alert>
        </ReviewDialog>
      )}
      {canImport && editing && (
        <TradeCorrection
          trade={editing}
          tickers={tickers}
          onClose={() => setEditing(undefined)}
          onChanged={() => refresh('Trade corrected. See audit history for details.')}
        />
      )}
    </PageLayout>
  )
}

export default TradesPage
