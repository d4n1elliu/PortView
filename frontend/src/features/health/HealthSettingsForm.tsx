import { useId, useState } from 'react'

import { messageFrom } from '../../api/client'
import { saveHealthPreferences } from '../../api/health'
import type { AlertKind, HealthPreferences } from '../../api/health'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import { MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'

const labels: Record<AlertKind, string> = {
  drawdown: 'Drawdown',
  concentration: 'Concentrated holdings',
  drift: 'Allocation drift',
  missing_price: 'Missing prices',
  stale_price: 'Stale prices',
  cash_shortfall: 'Cash shortfalls',
  oversold: 'Oversold positions',
}
const kinds = Object.keys(labels) as AlertKind[]

type Props = { initial: HealthPreferences } & (
  { email: string; onApply?: never } | { email?: never; onApply: (limit: number) => void }
)

export default function HealthSettingsForm({ initial, email, onApply }: Props) {
  const note = useId()
  const [current, setCurrent] = useState(initial)
  const [draft, setDraft] = useState(String(Number(initial.drawdown_limit_pct)))
  const [selected, setSelected] = useState(initial.email_kinds)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const limit = Number(draft)
  const valid = limit >= 0.01 && limit <= 100 && Number(limit.toFixed(2)) === limit
  const limitChanged = limit !== Number(current.drawdown_limit_pct)
  const emailChanged = kinds.some(
    (kind) => selected.includes(kind) !== current.email_kinds.includes(kind),
  )
  const canSave = valid && (limitChanged || emailChanged) && !saving

  async function save() {
    if (!canSave) return
    setSaving(true)
    setError('')
    try {
      const next = current.can_manage
        ? await saveHealthPreferences({
            ...(limitChanged && { drawdown_limit_pct: String(limit) }),
            ...(emailChanged && { email_kinds: selected }),
          })
        : { ...current, drawdown_limit_pct: String(limit) }
      setCurrent(next)
      setDraft(String(Number(next.drawdown_limit_pct)))
      setSelected(next.email_kinds)
      setSaved(true)
      onApply?.(Number(next.drawdown_limit_pct))
    } catch (err) {
      setError(messageFrom(err, 'Could not save your health alert settings.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className={email ? 'space-y-4 text-sm' : 'w-full space-y-2 sm:w-64'}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
      onChange={() => {
        setSaved(false)
        setError('')
      }}
    >
      {email && (
        <fieldset disabled={saving} className="min-w-0">
          <legend className="font-medium">Email me about</legend>
          <p className={MUTED_TEXT + ' mt-1 wrap-anywhere'}>
            {current.email_available ? (
              <>
                After a price refresh, PortView sends one email to {email} for new issues you
                select. Open issues won’t repeat. Clear all selections to turn emails off.
              </>
            ) : (
              'Email delivery is paused. You can still turn off selected emails and change your drawdown limit.'
            )}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {kinds.map((kind) => {
              const checked = selected.includes(kind)
              return (
                <label
                  key={kind}
                  className="flex min-h-11 items-center gap-2 rounded-md border border-slate-200 px-3 py-2 has-checked:border-slate-400 has-checked:bg-slate-50 has-disabled:text-slate-600"
                >
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-slate-900"
                    checked={checked}
                    disabled={!current.email_available && !current.email_kinds.includes(kind)}
                    onChange={() =>
                      setSelected(
                        checked ? selected.filter((k) => k !== kind) : [...selected, kind],
                      )
                    }
                  />
                  {labels[kind]}
                </label>
              )
            })}
          </div>
        </fieldset>
      )}
      <div
        className={
          email
            ? 'flex flex-wrap items-end justify-between gap-3 border-t border-slate-100 pt-4'
            : 'flex flex-wrap items-end gap-2'
        }
      >
        <label className="text-sm font-medium">
          Drawdown limit (%)
          <input
            className={TEXT_INPUT + ' mt-1 block max-w-36'}
            type="number"
            required
            disabled={saving}
            min="0.01"
            max="100"
            step="0.01"
            inputMode="decimal"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-invalid={!valid}
            aria-describedby={note}
          />
        </label>
        <Button disabled={!canSave} className="h-10" type="submit">
          {saving ? 'Saving…' : email ? 'Save alert settings' : 'Apply'}
        </Button>
      </div>
      <p id={note} className={MUTED_TEXT} role="status">
        {!valid
          ? 'Enter 0.01 to 100 with up to two decimal places.'
          : !current.can_manage
            ? 'This limit applies until you leave the dashboard.'
            : saved
              ? 'Health alert settings saved.'
              : email
                ? 'The limit applies to your dashboard and the next portfolio check.'
                : 'Applies across your devices.'}
      </p>
      {error && <Alert variant="error">{error}</Alert>}
    </form>
  )
}
