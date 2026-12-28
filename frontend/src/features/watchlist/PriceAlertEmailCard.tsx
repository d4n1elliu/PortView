import { useState } from 'react'
import { Link } from 'react-router'

import { messageFrom } from '../../api/client'
import Alert from '../../components/ui/Alert'
import Card from '../../components/ui/Card'
import EmailSwitch from '../../components/ui/EmailSwitch'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { ACTION_BUTTON, MUTED_TEXT } from '../../lib/styles'
import { ROUTES } from '../../routes'
import { getAlertEmailSettings, setAlertEmails } from './api'
import type { AlertEmailSettings } from './api'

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
      <EmailSwitch
        label={`Send to ${email}`}
        name="Price alert emails"
        enabled={enabled}
        saving={saving}
        disabled={!available && !enabled}
        onToggle={toggle}
      >
        {available
          ? 'Get one email each time a daily close reaches your watchlist target. Past alerts stay in your history.'
          : enabled
            ? 'Email delivery is paused. You can still turn off price alert emails.'
            : 'Email delivery is unavailable for this account. You can still view alerts in PortView.'}
      </EmailSwitch>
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
        <Link className={ACTION_BUTTON} to={ROUTES.priceAlerts}>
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
