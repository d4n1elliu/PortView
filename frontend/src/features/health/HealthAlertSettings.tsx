import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'

import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { ACTION_BUTTON, MUTED_TEXT } from '../../lib/styles'
import { ROUTES } from '../../routes'
import HealthSettingsForm from './HealthSettingsForm'
import { getHealthPreferences } from './api'

export default function HealthAlertSettings({ email }: { email: string }) {
  const { state, reload } = useApiQuery(getHealthPreferences)
  const { hash } = useLocation()
  const section = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (hash === '#health-alerts' && state.status !== 'loading') {
      section.current?.focus()
      section.current?.scrollIntoView({ block: 'start' })
    }
  }, [hash, state.status])

  if (state.status === 'loaded' && !state.data.can_manage) return null
  return (
    <div id="health-alerts" ref={section} tabIndex={-1} className="scroll-mt-4 rounded-lg">
      <Card
        title="Portfolio health alerts"
        aside={
          state.status === 'loaded' && (
            <Link className={ACTION_BUTTON} to={ROUTES.healthAlerts}>
              Health alert history
            </Link>
          )
        }
      >
        {state.status === 'loading' && <p className={MUTED_TEXT}>Loading health alert settings…</p>}
        {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
        {state.status === 'loaded' && <HealthSettingsForm email={email} initial={state.data} />}
      </Card>
    </div>
  )
}
