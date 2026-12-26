import { useState } from 'react'
import { Link } from 'react-router'

import { messageFrom } from '../api/client'
import { getAlertEmailSettings, setAlertEmails } from '../api/watchlist'
import type { AlertEmailSettings } from '../api/watchlist'
import { useApiQuery } from '../hooks/useApiQuery'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'
import Alert from './Alert'
import Card from './Card'
import LoadError from './LoadError'

function EmailPreference({ email, initial }: { email: string; initial: AlertEmailSettings }) {
  const [{ enabled, available }, setSettings] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function toggle() {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      setSettings(await setAlertEmails(!enabled))
    } catch (err) {
      setError(messageFrom(err, 'Could not save your email preference.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <p className="text-sm font-medium wrap-anywhere">Send to {email}</p>
          <p id="alert-email-description" className={MUTED_TEXT}>
            {available
              ? 'Get one email each time a daily close reaches your watchlist target. Past alerts stay in your history.'
              : enabled
                ? 'Email delivery is paused. You can still turn off price alert emails.'
                : 'Email delivery is unavailable for this account. You can still view alerts in PortView.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-label="Price alert emails"
          aria-describedby="alert-email-description"
          aria-checked={enabled}
          aria-busy={saving}
          disabled={saving || (!available && !enabled)}
          onClick={toggle}
          className={
            'flex min-h-11 items-center gap-3 rounded-md text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ' +
            FOCUS_OUTLINE
          }
        >
          {saving ? 'Saving…' : enabled ? 'On' : 'Off'}
          <span
            aria-hidden="true"
            className={
              'flex h-6 w-11 items-center rounded-full p-0.5 ' +
              (enabled ? 'bg-slate-900' : 'bg-slate-400')
            }
          >
            <span
              className={
                'size-5 rounded-full bg-white shadow-sm motion-safe:transition-transform ' +
                (enabled ? 'translate-x-5' : '')
              }
            />
          </span>
        </button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
    </div>
  )
}

export default function PriceAlertEmailCard({ email }: { email: string }) {
  const { state, reload } = useApiQuery(getAlertEmailSettings)
  return (
    <Card
      title="Price alert emails"
      aside={
        <Link className={TEXT_LINK} to={ROUTES.priceAlerts}>
          Alert history
        </Link>
      }
    >
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading email preferences…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && <EmailPreference email={email} initial={state.data} />}
    </Card>
  )
}
