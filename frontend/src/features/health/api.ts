import { request } from '../../api/client'
import type { components } from '../../api/generated/schema'

type Schemas = components['schemas']
export type HealthReport = Schemas['HealthOverview']
export type HealthPreferences = Schemas['HealthPreferences']
export type AlertKind = HealthPreferences['email_kinds'][number]
export type HistoryAlert = Schemas['HealthAlertRead']
export type AlertFilter = 'all' | 'active' | 'resolved'

const path = '/portfolio/health'

export function getPortfolioHealth(signal: AbortSignal) {
  return request<HealthReport>(path, { signal })
}

export function getHealthPreferences(signal: AbortSignal) {
  return request<HealthPreferences>(path + '/preferences', { signal })
}

export function saveHealthPreferences(change: Schemas['HealthPreferenceChange']) {
  return request<HealthPreferences>(path + '/preferences', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  })
}

export function getHealthAlerts(
  status: AlertFilter,
  offset: number,
  signal: AbortSignal,
  kind: AlertKind | '',
) {
  const query = new URLSearchParams({ limit: '10', offset: String(offset) })
  if (status !== 'all') query.set('status', status)
  if (kind) query.set('kind', kind)
  return request<Schemas['HealthAlertPage']>(path + '/alerts?' + query, { signal })
}
