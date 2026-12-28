import { useState } from 'react'
import { Link } from 'react-router'

import { messageFrom } from '../api/client'
import { getReportSettings, setReportFrequency } from '../api/reports'
import type { ReportFrequency, ReportSettings } from '../api/reports'
import { useApiQuery } from '../hooks/useApiQuery'
import { ACTION_BUTTON, MUTED_TEXT } from '../lib/styles'
import { ROUTES } from '../routes'
import Alert from './ui/Alert'
import Card from './ui/Card'
import EmailSwitch from './ui/EmailSwitch'
import LoadError from './ui/LoadError'

const options = [
  {
    frequency: 'weekly',
    label: 'Weekly report',
    description: 'Every Monday at 8 am, covering the week that ended on Sunday.',
  },
  {
    frequency: 'monthly',
    label: 'Monthly report',
    description: 'On the first of each month at 8 am, covering the previous month.',
  },
] as const

function ReportPreferences({ email, initial }: { email: string; initial: ReportSettings }) {
  const [settings, setSettings] = useState(initial)
  const [saving, setSaving] = useState<ReportFrequency | null>(null)
  const [error, setError] = useState('')
  const dates = new Intl.DateTimeFormat('en-AU', {
    timeZone: settings.timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  })

  async function toggle(frequency: ReportFrequency) {
    if (saving) return
    setSaving(frequency)
    setError('')
    try {
      setSettings(await setReportFrequency(frequency, !settings[frequency]))
    } catch (err) {
      setError(messageFrom(err, 'Could not save your report preference.'))
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1 text-sm">
        <p className="wrap-anywhere">
          Send a summary of portfolio value, gains and losses, income, returns and risk to{' '}
          <strong className="font-medium">{email}</strong>.
        </p>
        <p className={MUTED_TEXT}>
          All times use {settings.timezone}. Your first report covers the current week or month.
        </p>
        {!settings.available && (
          <p className={MUTED_TEXT}>
            {settings.weekly || settings.monthly
              ? 'Report emails are paused. You can still turn them off.'
              : 'Report emails are unavailable for this account.'}
          </p>
        )}
      </div>
      {options.map(({ frequency, label, description }) => {
        const schedule = settings[frequency]
        return (
          <div key={frequency} className="border-t border-slate-200 pt-4">
            <EmailSwitch
              label={label}
              enabled={!!schedule}
              saving={saving === frequency}
              disabled={saving !== null || (!settings.available && !schedule)}
              onToggle={() => toggle(frequency)}
            >
              <p>{description}</p>
              {schedule && (
                <div aria-live="polite" className="mt-1 text-slate-700">
                  {settings.available && (
                    <p>Next scheduled email · {dates.format(new Date(schedule.next_attempt_at))}</p>
                  )}
                  {schedule.last_sent_at && (
                    <p>Last sent · {dates.format(new Date(schedule.last_sent_at))}</p>
                  )}
                </div>
              )}
            </EmailSwitch>
          </div>
        )
      })}
      {error && <Alert variant="error">{error}</Alert>}
    </div>
  )
}

export default function PortfolioReportCard({ email }: { email: string }) {
  const { state, reload } = useApiQuery(getReportSettings)
  return (
    <Card
      title="Portfolio reports"
      aside={
        <Link className={ACTION_BUTTON} to={ROUTES.reports}>
          Preview and history
        </Link>
      }
    >
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading report preferences…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && <ReportPreferences email={email} initial={state.data} />}
    </Card>
  )
}
