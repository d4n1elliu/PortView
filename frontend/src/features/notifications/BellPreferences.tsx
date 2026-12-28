import { useCallback, useState } from 'react'
import type { FormEvent } from 'react'

import { messageFrom } from '../../api/client'
import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatDateTime } from '../../lib/format'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import CategoryIcon from './CategoryIcon'
import { getPreferences, savePreferences } from './api'
import type {
  BellAction,
  BellCategory,
  BellChanges,
  BellMute,
  NotificationPreferences,
} from './api'
import { categoryLabels } from './describeNotification'
import { useNotifications, useVisibleRefresh } from './useNotifications'

const categories: BellCategory[] = ['health', 'watchlist', 'reports']
const descriptions = {
  health: 'Drawdowns, allocation drift and data quality alerts.',
  watchlist: 'Daily closing prices that reach your targets.',
  reports: 'Delivery outcomes for weekly and monthly reports.',
}

const actions: Record<BellAction, string> = {
  resume: 'Show in bell',
  pause_1h: 'Pause for 1 hour',
  pause_8h: 'Pause for 8 hours',
  pause_24h: 'Pause for 24 hours',
  mute: 'Mute until resumed',
}

function currentSetting(mute?: BellMute) {
  if (!mute) return 'resume'
  return mute.muted_until ? 'paused' : 'mute'
}

interface CategoryRowProps {
  category: BellCategory
  mute?: BellMute
  change?: BellAction
  onChange: (value?: BellAction) => void
}

function CategoryRow({ category, mute, change, onChange }: CategoryRowProps) {
  const current = currentSetting(mute)
  const id = 'bell-' + category

  return (
    <div className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-center sm:gap-5 sm:px-6">
      <div className="flex items-start gap-3">
        <CategoryIcon category={category} />
        <div className="min-w-0 space-y-1">
          <label htmlFor={id} className="font-semibold">
            {categoryLabels[category]}
          </label>
          <div id={id + '-info'} className={MUTED_TEXT}>
            <p>{descriptions[category]}</p>
            {!change && mute?.muted_until && (
              <p className="mt-1 font-medium text-amber-800">
                Paused until{' '}
                <time dateTime={mute.muted_until}>{formatDateTime(mute.muted_until)}</time> (local
                time)
              </p>
            )}
          </div>
        </div>
      </div>
      <select
        id={id}
        aria-describedby={id + '-info'}
        className={`${TEXT_INPUT} ${FOCUS_OUTLINE}`}
        value={change ?? current}
        onChange={(event) => {
          const value = event.target.value
          onChange(value === current ? undefined : (value as BellAction))
        }}
      >
        {current === 'paused' && <option value="paused">Keep current pause</option>}
        {Object.entries(actions).map(([action, label]) => (
          <option key={action} value={action}>
            {label}
          </option>
        ))}
      </select>
    </div>
  )
}

export default function BellPreferences() {
  const notifications = useNotifications()
  const [changes, setChanges] = useState<BellChanges>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  // Use the PATCH response until the next focus or timer refresh.
  const [snapshot, setSnapshot] = useState<NotificationPreferences | null>(null)
  const load = useCallback(
    async (signal: AbortSignal) => snapshot ?? getPreferences(signal),
    [snapshot],
  )
  const { state, reload } = useApiQuery(load, { keepPreviousData: true })
  const refresh = useCallback(() => {
    setSaved(false)
    setSnapshot(null)
    reload()
  }, [reload])
  useVisibleRefresh(refresh)
  const dirty = Object.keys(changes).length > 0
  const preferences = snapshot ?? (state.status === 'loaded' ? state.data : null)

  function edit(next: BellChanges) {
    setSaved(false)
    setError('')
    setChanges(next)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving || !dirty || !preferences?.can_manage) return
    setSaving(true)
    setError('')
    try {
      setSnapshot(await savePreferences(changes))
      setChanges({})
      setSaved(true)
      notifications?.refresh()
    } catch (err) {
      setError(messageFrom(err, 'Could not save your bell preferences.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card
      title="In-app bell"
      padded={false}
      aside={
        preferences?.can_manage && (
          <Badge tone={dirty ? 'warning' : 'neutral'}>
            {dirty
              ? 'Unsaved changes'
              : preferences.muted.length
                ? categories.length -
                  preferences.muted.length +
                  ' of ' +
                  categories.length +
                  ' categories on'
                : 'All categories on'}
          </Badge>
        )
      }
    >
      {state.status === 'loading' && (
        <p className={MUTED_TEXT + ' px-4 pb-5 sm:px-6'} role="status">
          Loading bell preferences…
        </p>
      )}
      {state.status === 'error' && (
        <LoadError message={state.message} onRetry={reload} className="px-4 pb-5 sm:px-6" />
      )}
      {preferences && !preferences.can_manage && (
        <p className={MUTED_TEXT + ' px-4 pb-5 sm:px-6'}>
          Bell preferences are only available on personal accounts. You can still read notifications
          in your inbox.
        </p>
      )}
      {preferences?.can_manage && (
        <form onSubmit={save} className="text-sm">
          <p className={MUTED_TEXT + ' px-4 pb-4 sm:px-6'}>
            These settings apply across your devices. Security alerts always appear in the bell.
          </p>
          <fieldset
            className="min-w-0 divide-y divide-slate-200 border-y border-slate-200"
            disabled={saving}
          >
            <legend className="sr-only">Bell settings by category</legend>
            {categories.map((category) => (
              <CategoryRow
                key={category}
                category={category}
                mute={preferences.muted.find((item) => item.category === category)}
                change={changes[category]}
                onChange={(value) => {
                  const next = { ...changes }
                  if (value) next[category] = value
                  else delete next[category]
                  edit(next)
                }}
              />
            ))}
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <CategoryIcon category="security" />
                <div className="space-y-1">
                  <p className="font-semibold">{categoryLabels.security}</p>
                  <p className={MUTED_TEXT}>
                    Unfamiliar sign-ins, failed attempts and account changes.
                  </p>
                </div>
              </div>
              <div className="max-sm:ml-12 sm:w-48">
                <Badge tone="positive">Always on</Badge>
              </div>
            </div>
          </fieldset>
          <div className="space-y-3 rounded-b-xl bg-slate-50/70 px-4 py-4 sm:px-6">
            {dirty && !saving && !error && (
              <p role="status" className={MUTED_TEXT}>
                Save to apply these changes to your bell.
              </p>
            )}
            {error && <Alert variant="error">{error}</Alert>}
            {saved && (
              <p className="font-medium text-emerald-800" role="status">
                Bell preferences saved.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 max-sm:[&>button]:grow">
              <Button type="submit" className="transition-none!" disabled={!dirty || saving}>
                {saving ? 'Saving…' : 'Save preferences'}
              </Button>
              {dirty && (
                <Button variant="secondary" disabled={saving} onClick={() => edit({})}>
                  Discard changes
                </Button>
              )}
              {preferences.muted.length > 0 && (
                <Button
                  variant="secondary"
                  className="sm:ml-auto"
                  disabled={saving}
                  onClick={() => {
                    const next: BellChanges = {}
                    for (const mute of preferences.muted) next[mute.category] = 'resume'
                    edit(next)
                  }}
                >
                  Show all in bell
                </Button>
              )}
            </div>
          </div>
        </form>
      )}
    </Card>
  )
}
