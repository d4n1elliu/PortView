import { request } from '../../api/client'
import type { paths } from '../../api/generated/schema'

const SESSIONS = '/auth/sessions'
const OTHERS = '/auth/sessions/others'

export type SessionOverview =
  paths[typeof SESSIONS]['get']['responses'][200]['content']['application/json']
export type OtherSession = SessionOverview['others'][number]

export function getSessions(signal: AbortSignal) {
  return request<SessionOverview>(SESSIONS, { signal })
}

export function revokeSession(reference: OtherSession['reference']) {
  return request<void>(OTHERS + '/' + encodeURIComponent(reference), { method: 'DELETE' })
}

export function revokeAllOtherSessions() {
  return request<void>(OTHERS, { method: 'DELETE' })
}
