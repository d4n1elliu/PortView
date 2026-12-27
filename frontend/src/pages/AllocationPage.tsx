import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { getAllocation, saveTargets } from '../api/allocation'
import type { AllocationReport } from '../api/allocation'
import { messageFrom } from '../api/client'
import Alert from '../components/ui/Alert'
import ViewSwitch from '../components/ui/ViewSwitch'
import Button from '../components/ui/Button'
import LoadError from '../components/ui/LoadError'
import { DEFAULT_CURRENCY } from '../config'
import AllocationBreakdown from '../features/allocation/AllocationBreakdown'
import AllocationSummary from '../features/allocation/AllocationSummary'
import PriceScenarios from '../features/allocation/PriceScenarios'
import RebalancePreview from '../features/allocation/RebalancePreview'
import TargetEditor from '../features/allocation/TargetEditor'
import { positionsFor } from '../features/allocation/weights'
import { useApiQuery } from '../hooks/useApiQuery'
import { useCurrencyParam } from '../hooks/useCurrencyParam'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { formatDateTime } from '../lib/format'
import { scenarioBase, type Scenario } from '../lib/priceScenarios'
import { can } from '../lib/roles'
import { MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

const views = ['Weights & trades', 'Price scenarios'] as const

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
  const [view, setView] = useState<(typeof views)[number]>(views[0])
  const [scenario, setScenario] = useState<Scenario>({ market: '-10', overrides: [] })
  const [error, setError] = useState('')
  const source = preview ?? saved
  const base = useMemo(() => scenarioBase(source), [source])
  const report =
    source.simulation && !base
      ? {
          ...source,
          simulation: null,
          warnings: source.warnings.length
            ? source.warnings
            : [
                'The projected balance could not be verified. Refresh the allocation and check prices.',
              ],
        }
      : source
  const { plan, simulation, warnings } = report
  const positions = positionsFor(report)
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
      <div className="flex flex-wrap items-center gap-2 max-sm:mb-4">
        <h1 className="mr-auto text-2xl font-semibold">Allocation</h1>
        <select
          aria-label="Currency"
          className={TEXT_INPUT + ' max-w-24 disabled:bg-slate-100'}
          value={plan.currency}
          onChange={(e) => changeCurrency(e.target.value)}
          disabled={!!preview}
        >
          {report.currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {!preview && (
          <button
            type="button"
            aria-label="Refresh"
            title="Refresh"
            className="grid size-11 shrink-0 place-items-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 sm:size-10"
            onClick={reload}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-4"
            >
              <path d="M17 2v5h-5M3 18v-5h5M17 7A7.5 7.5 0 0 0 3 8M3 13a7.5 7.5 0 0 0 14-1" />
            </svg>
          </button>
        )}
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>button]:grow">
          {preview && (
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
          )}
          <Button
            variant={preview && canSave ? 'secondary' : 'primary'}
            aria-haspopup="dialog"
            className="inline-flex items-center justify-center gap-2 transition-none!"
            disabled={saving}
            onClick={() => setEditing(true)}
          >
            {!preview && (
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <circle cx="10" cy="10" r="8" />
                <circle cx="10" cy="10" r="4" />
                <circle cx="10" cy="10" r="1" fill="currentColor" />
              </svg>
            )}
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
          <strong>Unsaved preview</strong>
          {' · '}
          {canSave
            ? 'Save targets to share them with the team and record the change in audit history.'
            : 'Only Operations and Portfolio Managers can save shared targets.'}{' '}
          Trades and cash stay unchanged.
        </Alert>
      )}
      <AllocationSummary report={report} positions={positions} />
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
      <div className="flex flex-wrap items-center justify-between gap-3 max-sm:mb-4">
        <ViewSwitch label="Allocation view" options={views} value={view} onChange={setView} />
        {!preview && (
          <p className={MUTED_TEXT + ' wrap-anywhere'}>
            {saved.saved_at ? (
              <>
                Saved by {saved.saved_by} · {formatDateTime(saved.saved_at)} ·{' '}
                <Link to={ROUTES.trades + '#audit'} className={TEXT_LINK}>
                  Audit history
                </Link>
              </>
            ) : (
              'No shared targets yet. Preview targets to estimate trades.'
            )}
          </p>
        )}
      </div>
      <AllocationBreakdown
        report={report}
        positions={positions}
        active={view === 'Weights & trades'}
      />
      {view === 'Price scenarios' ? (
        <PriceScenarios report={report} base={base} scenario={scenario} onChange={setScenario} />
      ) : (
        simulation && (
          <RebalancePreview
            simulation={simulation}
            positions={positions}
            currency={plan.currency}
          />
        )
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
    <PageLayout title={state.status === 'loaded' ? undefined : 'Allocation'}>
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
