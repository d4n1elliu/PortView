import type { RegistrationChallenge, VerificationChallenge, VerifyFactor } from '../../api/auth'
import { postJson, request, requestNoContent } from '../../api/client'
import type { components, paths } from '../../api/generated/schema'

const SESSIONS = '/auth/sessions'
const OTHERS = '/auth/sessions/others'

export type SessionOverview =
  paths[typeof SESSIONS]['get']['responses'][200]['content']['application/json']
export type OtherSession = SessionOverview['others'][number]

export function getSessions(signal: AbortSignal) {
  return request<SessionOverview>(SESSIONS, { signal })
}

export function revokeSession(reference: OtherSession['reference']) {
  return requestNoContent(OTHERS + '/' + encodeURIComponent(reference), { method: 'DELETE' })
}

export function revokeAllOtherSessions() {
  return requestNoContent(OTHERS, { method: 'DELETE' })
}

export type ActivityFilter = components['schemas']['ActivityFilter']
export type SecurityActivityPage = components['schemas']['SecurityActivityPage']
export type SecurityEvent = SecurityActivityPage['items'][number]

export function getSecurityActivity(
  category: ActivityFilter | '',
  limit: number,
  offset: number,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (category) params.set('category', category)
  return request<SecurityActivityPage>('/auth/security-activity?' + params, { signal })
}

export type PasskeyOverview = components['schemas']['PasskeyOverview']
export type Passkey = components['schemas']['PasskeyDetails']
export type BeginChange = components['schemas']['BeginChange']
export type PasskeyChange = components['schemas']['PasskeyChange']

export function getPasskeys(signal: AbortSignal) {
  return request<PasskeyOverview>('/auth/passkeys', { signal })
}

export function beginChange(change: BeginChange) {
  return postJson<VerificationChallenge | RegistrationChallenge>('/auth/passkeys/options', change)
}

export function verifyChange(proof: VerifyFactor) {
  return postJson<RegistrationChallenge | PasskeyChange>('/auth/passkeys/verify', proof)
}

export function registerPasskey(data: components['schemas']['RegisterPasskey']) {
  return postJson<PasskeyChange>('/auth/passkeys/register', data)
}
