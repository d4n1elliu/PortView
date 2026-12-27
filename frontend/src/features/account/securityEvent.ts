import { formatCount } from '../../lib/format'
import type { SecurityEvent } from './api'

const ACTIONS: Record<Exclude<SecurityEvent['kind'], 'sessions_revoked'>, string> = {
  signed_in: 'Signed in',
  sign_in_failed: 'Sign-in failed',
  signed_out: 'Signed out',
  password_changed: 'Password changed',
  password_reset: 'Password reset',
  passkey_added: 'Passkey added',
  passkey_removed: 'Passkey removed',
  recovery_codes_replaced: 'Recovery codes replaced',
  two_factor_disabled: 'Two-factor authentication turned off',
}

const METHODS = {
  password: 'Password',
  passkey: 'Passkey',
  recovery_code: 'Recovery code',
}

export function describeSecurityEvent(
  event: Pick<SecurityEvent, 'kind' | 'sessions_ended' | 'client_label' | 'method'>,
) {
  const { kind, sessions_ended: ended } = event
  const revoked = kind === 'sessions_revoked'
  const title = revoked
    ? 'Signed out of ' + formatCount(ended, 'other session', 'other sessions')
    : ACTIONS[kind]
  const detail =
    (revoked ? 'Requested from ' : '') +
    event.client_label +
    (event.method ? ' · ' + METHODS[event.method] : '') +
    (!revoked && ended > 0 ? ' · ' + formatCount(ended, 'session ended', 'sessions ended') : '')
  return { title, detail }
}
