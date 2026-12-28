import { useState } from 'react'
import type { FormEvent } from 'react'

import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import { supportsPasskeys } from '../../lib/passkeys'
import { MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'

interface Props {
  busy: boolean
  error: string | null
  allowRecovery?: boolean
  action?: string
  cancelLabel?: string
  onCancel: () => void
  onVerify: (code?: string) => void
}

function FactorPrompt({
  busy,
  error,
  allowRecovery = true,
  action = 'Verify passkey',
  cancelLabel = 'Cancel',
  onCancel,
  onVerify,
}: Props) {
  const available = supportsPasskeys()
  const [useCode, setUseCode] = useState(!available && allowRecovery)
  const [code, setCode] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || (useCode && !code.trim())) return
    onVerify(useCode ? code : undefined)
    setCode('')
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <Alert variant="error">{error}</Alert>}
      {!available && (
        <Alert variant="warning">
          This browser can’t use passkeys.{' '}
          {allowRecovery
            ? 'Use a saved recovery code or switch devices.'
            : 'Try a browser that supports passkeys.'}
        </Alert>
      )}
      {useCode ? (
        <label className="block text-sm font-medium">
          Recovery code
          <input
            className={TEXT_INPUT + ' mt-1 font-mono tracking-wide'}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            type="text"
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={64}
            required
            autoFocus
            disabled={busy}
          />
        </label>
      ) : (
        <p className={MUTED_TEXT}>
          Use your fingerprint, face, device PIN or security key to confirm.
        </p>
      )}
      <div className="flex flex-wrap gap-2 max-sm:[&>button]:w-full">
        {(available || useCode) && (
          <Button type="submit" disabled={busy || (useCode && !code.trim())} autoFocus={!useCode}>
            {busy ? 'Verifying…' : useCode && action === 'Verify passkey' ? 'Verify code' : action}
          </Button>
        )}
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
      {allowRecovery && available && (
        <button
          type="button"
          className={TEXT_LINK + ' text-sm max-sm:min-h-11'}
          disabled={busy}
          onClick={() => {
            setCode('')
            setUseCode(!useCode)
          }}
        >
          {useCode ? 'Use a passkey instead' : 'Use a recovery code'}
        </button>
      )}
    </form>
  )
}

export default FactorPrompt
