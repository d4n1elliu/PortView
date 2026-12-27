import { useEffect, useRef, useState } from 'react'

import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatDateTime } from '../../lib/format'
import { supportsPasskeys } from '../../lib/passkeys'
import { MUTED_TEXT } from '../../lib/styles'
import PasskeyForm from './PasskeyForm'
import type { Change } from './PasskeyForm'
import RecoveryCodes from './RecoveryCodes'
import { getPasskeys } from './api'
import type { PasskeyOverview } from './api'

function PasskeyList({
  overview,
  onSelect,
}: {
  overview: PasskeyOverview
  onSelect: (change: Change) => void
}) {
  const { passkeys, recovery_codes_remaining } = overview
  const enabled = passkeys.length > 0
  const available = supportsPasskeys()
  return (
    <div className="space-y-4 text-sm">
      <p className={MUTED_TEXT}>
        {enabled
          ? 'After your password, confirm each sign-in with a passkey or a single-use recovery code.'
          : 'Add a passkey to confirm sign-ins after your password. Use your fingerprint, face, device PIN or security key.'}
      </p>
      {!available && (
        <Alert variant="warning">
          To add a passkey, use a supported browser on a secure connection.
        </Alert>
      )}
      {enabled && (
        <>
          <ul aria-label="Your passkeys" className="divide-y divide-slate-200">
            {passkeys.map((key) => (
              <li
                key={key.reference}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0"
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-medium wrap-anywhere">{key.label}</p>
                  <div className="flex flex-wrap gap-x-5 text-slate-600">
                    <span>
                      Added <time dateTime={key.created_at}>{formatDateTime(key.created_at)}</time>
                    </span>
                    {key.last_used_at && (
                      <span>
                        Last used{' '}
                        <time dateTime={key.last_used_at}>{formatDateTime(key.last_used_at)}</time>
                      </span>
                    )}
                  </div>
                </div>
                {passkeys.length > 1 && available && (
                  <Button
                    variant="secondary"
                    aria-label={'Remove ' + key.label}
                    onClick={() => onSelect({ action: 'remove', key })}
                  >
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
            <span className={MUTED_TEXT}>{recovery_codes_remaining} recovery codes available</span>
            <Button variant="secondary" onClick={() => onSelect({ action: 'regenerate' })}>
              Replace recovery codes
            </Button>
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {available && (
          <Button onClick={() => onSelect({ action: 'add' })}>
            {enabled ? 'Add passkey' : 'Set up a passkey'}
          </Button>
        )}
        {enabled && (
          <Button variant="secondary" onClick={() => onSelect({ action: 'disable' })}>
            Turn off two-factor authentication
          </Button>
        )}
      </div>
    </div>
  )
}

const SUCCESS = {
  add: 'Passkey added.',
  remove: 'Passkey removed.',
  regenerate: 'Recovery codes replaced.',
  disable: 'Two-factor authentication turned off.',
}

function PasskeySettings({ onChanged }: { onChanged: () => void }) {
  const { state, reload } = useApiQuery(getPasskeys)
  const [change, setChange] = useState<Change | null>(null)
  const [notice, setNotice] = useState('')
  const [codes, setCodes] = useState<string[]>([])
  const summary = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)

  useEffect(() => {
    if (restoreFocus.current && !change && !codes.length && state.status !== 'loading') {
      summary.current?.focus()
      restoreFocus.current = false
    }
  }, [change, codes, state.status])

  if (state.status === 'loaded' && !state.data.can_manage) return null
  const enabled = state.status === 'loaded' && state.data.passkeys.length > 0

  return (
    <Card
      title="Two-factor authentication"
      aside={
        state.status === 'loaded' && (
          <Badge tone={enabled ? 'positive' : 'neutral'}>{enabled ? 'On' : 'Off'}</Badge>
        )
      }
    >
      <div className="space-y-4">
        {notice && (
          <Alert variant="success">{notice} You’ve been signed out everywhere else.</Alert>
        )}
        {codes.length > 0 ? (
          <RecoveryCodes codes={codes} onDone={() => setCodes([])} />
        ) : change ? (
          <PasskeyForm
            change={change}
            onCancel={() => setChange(null)}
            onSaved={(newCodes) => {
              setNotice(SUCCESS[change.action])
              setCodes(newCodes)
              setChange(null)
              reload()
              onChanged()
            }}
          />
        ) : (
          <div ref={summary} tabIndex={-1}>
            {state.status === 'loading' && (
              <p role="status" className={MUTED_TEXT}>
                Loading passkeys…
              </p>
            )}
            {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
            {state.status === 'loaded' && (
              <PasskeyList
                overview={state.data}
                onSelect={(selected) => {
                  restoreFocus.current = true
                  setNotice('')
                  setChange(selected)
                }}
              />
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

export default PasskeySettings
