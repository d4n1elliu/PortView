import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { getAllocation, saveTargets } from '../api/allocation'
import type { AllocationReport } from '../api/allocation'
import { messageFrom } from '../api/client'
import Alert from '../components/ui/Alert'
import AllocationBreakdown from '../components/AllocationBreakdown'
import Button from '../components/ui/Button'
import LoadError from '../components/ui/LoadError'
import PriceScenarios from '../components/PriceScenarios'
import RebalancePreview from '../components/RebalancePreview'
import TargetEditor from '../components/TargetEditor'
import { DEFAULT_CURRENCY } from '../config'
import { useApiQuery } from '../hooks/useApiQuery'
import { useCurrencyParam } from '../hooks/useCurrencyParam'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { formatCurrency, formatDateTime, NO_VALUE } from '../lib/format'
import type { Scenario } from '../lib/priceScenarios'
import { can } from '../lib/roles'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

interface Props {
  initial: AllocationReport
  changeCurrency: (currency: string) => void
  reload: () => void
}

function AllocationView({ initial, changeCurrency, reload }: Props) {
  const { state: auth } = useAuth()
  const canSave = can(auth.status === 'signedIn' ? auth.user : null, 'manage_targets')
  const [saved, setSaved] = useState(initial)
  const [preview, setPreview] = useState<AllocationReport>()
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState('Weights & trades')
  const [scenario, setScenario] = useState<Scenario>({ market: '-10', overrides: [] })
  const [error, setError] = useState('')
  const report = preview ?? saved
  const { plan, rows, simulation, total_value, warnings } = report
  const hasPlan = !!preview || plan.revision > 0

  async function save() {
    if (!preview || saving) return
    setSaving(true)
    setError('')
    try {
      setSaved(await saveTargets(preview.plan))
      setPreview(undefined)
    } catch (e) {
      setError(messageFrom(e, 'Could not save targets.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <label>
              <span className="sr-only">Currency</span>
              <select
                className={TEXT_INPUT}
                value={plan.currency}
                onChange={(e) => changeCurrency(e.target.value)}
                disabled={!!preview}
              >
                {report.currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <span className="text-xl font-semibold tabular-nums">
              {total_value === null ? NO_VALUE : formatCurrency(total_value, plan.currency)}
            </span>
            <span className={MUTED_TEXT}>Holdings and cash</span>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {preview ? (
              'Unsaved preview'
            ) : saved.saved_at ? (
              <>
                Saved by {saved.saved_by} · {formatDateTime(saved.saved_at)} ·{' '}
                <Link to={ROUTES.trades + '#audit'} className={TEXT_LINK}>
                  Audit history
                </Link>
              </>
            ) : (
              'No shared targets yet. Preview target weights to see the estimated trades.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {preview ? (
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => {
                setPreview(undefined)
                setError('')
              }}
            >
              Discard preview
            </Button>
          ) : (
            <Button variant="secondary" onClick={reload}>
              Refresh
            </Button>
          )}
          <Button
            variant={preview && canSave ? 'secondary' : 'primary'}
            disabled={saving}
            onClick={() => setEditing(true)}
          >
            {hasPlan ? 'Edit targets' : 'Preview targets'}
          </Button>
          {preview && canSave && (
            <Button disabled={saving} onClick={save}>
              {saving ? 'Saving…' : 'Save targets'}
            </Button>
          )}
        </div>
      </div>
      {error && (
        <Alert variant="error">
          {error}{' '}
          <button className={TEXT_LINK} onClick={reload}>
            Discard and reload
          </button>
        </Alert>
      )}
      {preview && (
        <Alert variant="info">
          {canSave
            ? 'Save targets to share them with the team and record the change in audit history.'
            : 'Only Operations and Portfolio Managers can save shared targets.'}{' '}
          Trades and cash stay unchanged.
        </Alert>
      )}
      {warnings.length > 0 && (
        <Alert variant="warning">
          <p className="font-semibold">Rebalance preview unavailable</p>
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
          <div className="mt-2 flex flex-wrap gap-4">
            <Link to={ROUTES.cash} className={TEXT_LINK}>
              Review cash
            </Link>
            <Link to={ROUTES.holdings} className={TEXT_LINK}>
              Review holdings
            </Link>
            <Link to={ROUTES.trades} className={TEXT_LINK}>
              Review trades
            </Link>
          </div>
        </Alert>
      )}
      {hasPlan && total_value !== null && Number(total_value) > 0 && (
        <p className={MUTED_TEXT} role="status">
          {rows.filter((row) => row.outside_limit).length} of {rows.length} positions at or beyond
          the drift limit · {rows.filter((row) => row.concentrated).length} above the concentration
          limit
        </p>
      )}
      <div
        role="group"
        aria-label="Allocation view"
        className="flex gap-5 border-b border-slate-200 text-sm font-medium"
      >
        {['Weights & trades', 'Price scenarios'].map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={view === name}
            className={
              'border-b-2 border-transparent py-2 text-slate-600 hover:text-slate-900 aria-pressed:border-blue-600 aria-pressed:text-blue-700 ' +
              FOCUS_OUTLINE
            }
            onClick={() => setView(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {view === 'Price scenarios' ? (
        <PriceScenarios report={report} scenario={scenario} onChange={setScenario} />
      ) : (
        <>
          <AllocationBreakdown report={report} />
          {simulation && <RebalancePreview simulation={simulation} currency={plan.currency} />}
        </>
      )}
      {editing && (
        <TargetEditor
          report={report}
          onClose={() => setEditing(false)}
          onPreview={(next) => {
            setError('')
            setPreview(next)
          }}
        />
      )}
    </>
  )
}

export default function AllocationPage() {
  const [currency, setCurrency] = useCurrencyParam(DEFAULT_CURRENCY)
  const load = useCallback((signal: AbortSignal) => getAllocation(currency, signal), [currency])
  const { state, reload } = useApiQuery(load)
  return (
    <PageLayout title="Allocation">
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading allocation…</p>}
      {state.status === 'error' && (
        <>
          <LoadError message={state.message} onRetry={reload} />
          {currency !== DEFAULT_CURRENCY && (
            <Button variant="secondary" onClick={() => setCurrency(DEFAULT_CURRENCY)}>
              Return to {DEFAULT_CURRENCY}
            </Button>
          )}
        </>
      )}
      {state.status === 'loaded' && (
        <AllocationView initial={state.data} changeCurrency={setCurrency} reload={reload} />
      )}
    </PageLayout>
  )
}
