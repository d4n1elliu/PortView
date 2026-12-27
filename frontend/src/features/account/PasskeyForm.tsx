import { useEffect, useRef, useState } from 'react'

import type { RegistrationChallenge, VerificationChallenge } from '../../api/auth'
import { ApiError, messageFrom } from '../../api/client'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import PasswordField from '../../components/ui/PasswordField'
import { createPasskey, factorProof } from '../../lib/passkeys'
import { MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import FactorPrompt from './FactorPrompt'
import { beginChange, registerPasskey, verifyChange } from './api'
import type { Passkey, PasskeyChange } from './api'

export type Change =
  { action: 'add' | 'regenerate' | 'disable' } | { action: 'remove'; key: Passkey }

const CONFIRM = {
  add: 'Verify passkey',
  remove: 'Remove passkey',
  regenerate: 'Replace codes',
  disable: 'Turn off two-factor authentication',
}

const DESCRIPTION = {
  add: 'Choose a name you’ll recognise, such as “Work laptop”.',
  remove: 'You’ll need one of your other passkeys to sign in.',
  regenerate: 'All your previous recovery codes will stop working.',
  disable:
    'All your passkeys and recovery codes will be removed. You’ll sign in with your password alone.',
}

interface Props {
  change: Change
  onCancel: () => void
  onSaved: (codes: string[]) => void
}

type Challenge = RegistrationChallenge | VerificationChallenge

function PasskeyForm({ change, onCancel, onSaved }: Props) {
  const { action } = change
  const [password, setPassword] = useState('')
  const [label, setLabel] = useState('')
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const passwordBox = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!challenge && action !== 'add') passwordBox.current?.focus()
  }, [action, challenge])

  async function submit(send: () => Promise<Challenge | PasskeyChange>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await send()
      if ('recovery_codes' in result) onSaved(result.recovery_codes)
      else setChallenge(result)
    } catch (error) {
      if (error instanceof ApiError) setChallenge(null)
      setError(messageFrom(error, 'Could not update your passkeys.'))
    } finally {
      setPassword('')
      setBusy(false)
    }
  }

  function begin() {
    void submit(() =>
      beginChange({
        action,
        current_password: password,
        reference: change.action === 'remove' ? change.key.reference : undefined,
      }),
    )
  }

  return (
    <div className="max-w-md space-y-3 text-sm">
      <h3 className="font-semibold wrap-anywhere">
        {change.action === 'remove'
          ? 'Remove “' + change.key.label + '”?'
          : action === 'add'
            ? 'Add a passkey'
            : CONFIRM[action] + '?'}
      </h3>
      {challenge && 'authentication_options' in challenge ? (
        <>
          <p>
            {action === 'add'
              ? 'Verify an existing passkey before adding another.'
              : DESCRIPTION[action]}
          </p>
          <FactorPrompt
            busy={busy}
            error={error}
            action={CONFIRM[action]}
            allowRecovery={action === 'disable' || action === 'regenerate'}
            onCancel={onCancel}
            onVerify={(code) =>
              submit(async () => verifyChange(await factorProof(challenge, code)))
            }
          />
        </>
      ) : challenge ? (
        <>
          <p className="wrap-anywhere">Follow your device’s prompt to create “{label.trim()}”.</p>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button
              autoFocus
              disabled={busy}
              onClick={() =>
                submit(async () => registerPasskey(await createPasskey(challenge, label)))
              }
            >
              {busy ? 'Creating…' : 'Create passkey'}
            </Button>
            <Button variant="secondary" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            begin()
          }}
        >
          <p className={MUTED_TEXT}>
            {DESCRIPTION[action]} This change signs you out on other devices.
          </p>
          {error && <Alert variant="error">{error}</Alert>}
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            {action === 'add' && (
              <label className="block font-medium">
                Passkey name
                <input
                  className={TEXT_INPUT + ' mt-1'}
                  autoComplete="off"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  maxLength={60}
                  required
                  autoFocus
                />
              </label>
            )}
            <PasswordField
              label="Confirm your password"
              autoComplete="current-password"
              value={password}
              inputRef={passwordBox}
              onChange={setPassword}
            />
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || (action === 'add' && !label.trim())}>
              {busy ? 'Checking…' : 'Continue'}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

export default PasskeyForm
