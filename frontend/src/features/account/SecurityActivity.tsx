import { useCallback, useRef, useState } from 'react'

import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatCount, formatDateTime, formatRange } from '../../lib/format'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import { getSecurityActivity } from './api'
import type { ActivityFilter, SecurityActivityPage, SecurityEvent } from './api'

const PAGE_SIZE = 5
const FILTERS: Record<ActivityFilter, string> = {
  sign_ins: 'Successful sign-ins',
  failed_sign_ins: 'Failed sign-ins',
  passwords: 'Password changes',
  passkeys: 'Passkey changes',
  recovery_codes: 'Recovery codes',
  sessions: 'Sessions',
}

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

function EventRow({ event }: { event: SecurityEvent }) {
  const { kind, sessions_ended: ended } = event
  const revoked = kind === 'sessions_revoked'
  const title = revoked
    ? 'Signed out of ' + formatCount(ended, 'other session', 'other sessions')
    : ACTIONS[kind]
  return (
    <li className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:justify-between sm:gap-4">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2 font-medium">
          <span className={kind === 'sign_in_failed' ? 'text-red-700' : ''}>{title}</span>
          {event.new_browser && <Badge tone="warning">New browser</Badge>}
        </div>
        <p className="text-slate-600">
          {revoked && 'Requested from '}
          {event.client_label}
          {event.method && ' · ' + METHODS[event.method]}
          {!revoked && ended > 0 && ' · ' + formatCount(ended, 'session ended', 'sessions ended')}
        </p>
      </div>
      <time className="shrink-0 text-slate-600" dateTime={event.created_at}>
        {formatDateTime(event.created_at)}
      </time>
    </li>
  )
}

function EventList({ page }: { page: SecurityActivityPage }) {
  const { items, total, offset } = page
  return (
    <>
      <ul
        aria-label="Security events"
        className="divide-y divide-slate-200 border-t border-slate-200"
      >
        {items.map((event) => (
          <EventRow key={event.id} event={event} />
        ))}
      </ul>
      {items.some((event) => event.new_browser) && (
        <details className={`border-t border-slate-200 pt-3 ${MUTED_TEXT}`}>
          <summary className={`cursor-pointer font-medium text-slate-900 ${FOCUS_OUTLINE}`}>
            Why is a browser marked as new?
          </summary>
          <p className="mt-2">
            PortView uses a cookie to recognise this browser for 90 days after each sign-in.
            Clearing cookies, using private browsing or changing your password can make a familiar
            browser appear new.
          </p>
          <p className="mt-2">
            If you don’t recognise a sign-in, sign out of other sessions above and change your
            password.
          </p>
        </details>
      )}
      <p role="status" className={total > PAGE_SIZE ? MUTED_TEXT + ' pt-3' : 'sr-only'}>
        {total <= PAGE_SIZE
          ? formatCount(total, 'event', 'events')
          : items.length === 1
            ? `Event ${offset + 1} of ${total}`
            : formatRange(offset, items.length, total) + ' events'}
      </p>
    </>
  )
}

function SecurityActivity() {
  const [category, setCategory] = useState<ActivityFilter | ''>('')
  const [offset, setOffset] = useState(0)
  const filter = useRef<HTMLSelectElement>(null)
  const load = useCallback(
    (signal: AbortSignal) => getSecurityActivity(category, PAGE_SIZE, offset, signal),
    [category, offset],
  )
  const { state, reload } = useApiQuery(load)
  const page = state.status === 'loaded' ? state.data : null
  if (page && !page.available) return null

  function changePage(next: number) {
    setOffset(next)
    filter.current?.focus()
  }

  return (
    <Card
      title="Security activity"
      padded={false}
      aside={
        <Button
          variant="secondary"
          aria-label="Refresh security activity"
          onClick={() => (offset ? setOffset(0) : reload())}
        >
          Refresh
        </Button>
      }
    >
      <div className="px-4 pb-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
          <select
            ref={filter}
            aria-label="Filter security activity"
            className={`${TEXT_INPUT} ${FOCUS_OUTLINE} sm:w-auto`}
            value={category}
            onChange={(event) => {
              setCategory(event.target.value as ActivityFilter | '')
              setOffset(0)
            }}
          >
            <option value="">All activity</option>
            {Object.entries(FILTERS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <p className={MUTED_TEXT}>Last 90 days · Local time</p>
        </div>
        {state.status === 'loading' && (
          <p role="status" className={MUTED_TEXT}>
            Loading activity…
          </p>
        )}
        {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
        {page && page.items.length > 0 && <EventList page={page} />}
        {page &&
          page.items.length === 0 &&
          (offset > 0 ? (
            <Button variant="secondary" onClick={() => changePage(0)}>
              Return to first page
            </Button>
          ) : (
            <p role="status" className={MUTED_TEXT}>
              {category ? 'No activity matches this filter.' : 'No security activity yet.'}
            </p>
          ))}
      </div>
      {page && (
        <Pagination pageSize={PAGE_SIZE} offset={offset} total={page.total} onChange={changePage} />
      )}
    </Card>
  )
}

export default SecurityActivity
