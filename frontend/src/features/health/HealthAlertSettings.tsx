import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

import { getHealthPreferences } from '../../api/health'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { MUTED_TEXT } from '../../lib/styles'
import HealthSettingsForm from './HealthSettingsForm'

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
      <Card title="Portfolio health alerts">
        {state.status === 'loading' && <p className={MUTED_TEXT}>Loading health alert settings…</p>}
        {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
        {state.status === 'loaded' && <HealthSettingsForm email={email} initial={state.data} />}
      </Card>
    </div>
  )
}
