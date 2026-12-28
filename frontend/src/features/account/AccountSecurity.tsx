import { useEffect, useRef, useState } from 'react'

import { ApiError } from '../../api/client'
import ChangePasswordForm from '../../components/ChangePasswordForm'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatDateTime } from '../../lib/format'
import { MUTED_TEXT } from '../../lib/styles'
import { useNotifications } from '../notifications/useNotifications'
import PasskeySettings from './PasskeySettings'
import SecurityActivity from './SecurityActivity'
import { getSessions, revokeAllOtherSessions, revokeSession } from './api'
import type { OtherSession, SessionOverview } from './api'

type Target = OtherSession | 'all'
type Notice = { variant: 'success' | 'info'; message: string }

function SessionRow({
  session,
  onSignOut,
}: {
  session: SessionOverview['current']
  onSignOut?: () => void
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm first:pt-0">
      <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          >
            <rect x="2" y="4" width="20" height="14" rx="2" />
            <path d="M2 8h20M5 6h.1M8 6h.1M12 18v3m-5 0h10" />
          </svg>
        </span>
        <div className="min-w-0 space-y-1 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{session.client_label}</span>
            {!onSignOut && <Badge tone="positive">This session</Badge>}
          </div>
          <div className="flex flex-col gap-x-5 text-slate-600 sm:flex-row sm:flex-wrap">
            <span>
              Signed in{' '}
              <time dateTime={session.created_at}>{formatDateTime(session.created_at)}</time>
            </span>
            <span>
              Expires{' '}
              <time dateTime={session.expires_at}>{formatDateTime(session.expires_at)}</time>
            </span>
          </div>
        </div>
      </div>
      {onSignOut && (
        <Button
          variant="secondary"
          aria-label={`Sign out of ${session.client_label}, signed in ${formatDateTime(session.created_at)}`}
          onClick={onSignOut}
        >
          Sign out
        </Button>
      )}
    </li>
  )
}

function SessionList({
  overview,
  review,
}: {
  overview: SessionOverview
  review: (target: Target) => void
}) {
  const { current, can_manage } = overview
  const others = can_manage ? overview.others : []
  return (
    <>
      <ul aria-label="Active sessions" className="divide-y divide-slate-200">
        <SessionRow session={current} />
        {others.map((session) => (
          <SessionRow key={session.reference} session={session} onSignOut={() => review(session)} />
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
        <p className={MUTED_TEXT}>
          {!can_manage
            ? 'This account can only view the current session.'
            : others.length === 0
              ? 'No other active sessions.'
              : 'Browser names are estimates. Times are shown in your local time zone.'}
        </p>
        {others.length > 1 && (
          <Button variant="secondary" onClick={() => review('all')}>
            Sign out all other sessions
          </Button>
        )}
      </div>
    </>
  )
}

function AccountSecurity() {
  const notifications = useNotifications()
  const { state, reload } = useApiQuery(getSessions)
  const [target, setTarget] = useState<Target | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [activityVersion, setActivityVersion] = useState(0)
  const refreshButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (notice) refreshButton.current?.focus()
  }, [notice])

  function refresh() {
    setNotice(null)
    reload()
  }

  function afterChange(message: Notice | null = null) {
    setNotice(message)
    notifications?.refresh()
    reload()
    setActivityVersion((version) => version + 1)
  }

  async function revoke(selection: Target) {
    try {
      if (selection === 'all') await revokeAllOtherSessions()
      else await revokeSession(selection.reference)
      afterChange({
        variant: 'success',
        message:
          selection === 'all'
            ? 'Signed out of all other sessions.'
            : `Signed out of ${selection.client_label}.`,
      })
    } catch (error) {
      if (selection === 'all' || !(error instanceof ApiError) || error.status !== 404) throw error
      afterChange({ variant: 'info', message: 'That session had already ended.' })
    }
  }

  return (
    <>
      <Card
        title="Active sessions"
        aside={
          <Button
            ref={refreshButton}
            variant="secondary"
            aria-label="Refresh sessions"
            onClick={refresh}
          >
            Refresh
          </Button>
        }
      >
        {notice && (
          <div className="mb-3">
            <Alert variant={notice.variant}>{notice.message}</Alert>
          </div>
        )}
        {state.status === 'loading' && (
          <p role="status" className={MUTED_TEXT + ' min-h-28 sm:min-h-24'}>
            Loading sessions…
          </p>
        )}
        {state.status === 'error' && <LoadError message={state.message} onRetry={refresh} />}
        {state.status === 'loaded' && (
          <SessionList
            overview={state.data}
            review={(selection) => {
              setNotice(null)
              setTarget(selection)
            }}
          />
        )}
      </Card>
      <div id="change-password" tabIndex={-1} className="scroll-mt-5 rounded-xl">
        <Card title="Change password">
          <ChangePasswordForm onChanged={afterChange} />
        </Card>
      </div>
      <PasskeySettings onChanged={afterChange} />
      <SecurityActivity key={activityVersion} />
      {target && (
        <ReviewDialog
          title={
            target === 'all'
              ? 'Sign out all other sessions?'
              : `Sign out of ${target.client_label}?`
          }
          action={target === 'all' ? 'Sign out all others' : 'Sign out'}
          reason={false}
          onSave={() => revoke(target)}
          onClose={() => setTarget(null)}
        >
          <p>
            {target === 'all'
              ? 'All other sessions will end.'
              : `The session that started on ${formatDateTime(target.created_at)} will end.`}{' '}
            You’ll stay signed in here.
          </p>
        </ReviewDialog>
      )}
    </>
  )
}

export default AccountSecurity
