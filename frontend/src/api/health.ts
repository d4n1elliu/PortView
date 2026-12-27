import { request } from './client'
import type { components } from './generated/schema'

type Schemas = components['schemas']
export type HealthReport = Schemas['HealthOverview']
export type HealthPreferences = Schemas['HealthPreferences']
export type AlertKind = HealthPreferences['email_kinds'][number]
export type HealthAlert = HealthReport['alerts'][number]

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
