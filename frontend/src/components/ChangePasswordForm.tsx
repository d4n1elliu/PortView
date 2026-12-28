import { useState } from 'react'
import type { FormEvent } from 'react'

import { changePassword } from '../api/auth'
import { messageFrom } from '../api/client'
import { MIN_PASSWORD_LENGTH } from '../config'
import { newPasswordProblem } from '../lib/passwords'
import Alert from './ui/Alert'
import Button from './ui/Button'
import PasswordField from './ui/PasswordField'

type FormState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved' }
  | { status: 'error'; message: string }

function ChangePasswordForm({ onChanged }: { onChanged: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [state, setState] = useState<FormState>({ status: 'idle' })

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const problem = newPasswordProblem(newPassword, confirmation)
    if (problem !== null) {
      setState({ status: 'error', message: problem })
      return
    }

    setState({ status: 'saving' })
    try {
      await changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmation('')
      setState({ status: 'saved' })
      onChanged()
    } catch (error) {
      setState({ status: 'error', message: messageFrom(error, 'The password was not changed.') })
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-slate-600">
        Use at least {MIN_PASSWORD_LENGTH} characters. Changing your password signs you out on other
        devices.
      </p>
      {state.status === 'saved' && (
        <Alert variant="success">
          Your password has been changed. You have been signed out everywhere else.
        </Alert>
      )}
      {state.status === 'error' && <Alert variant="error">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 sm:w-[calc(50%-0.5rem)]">
          <PasswordField
            label="Current password"
            value={currentPassword}
            autoComplete="current-password"
            onChange={setCurrentPassword}
          />
        </div>
        <PasswordField
          label="New password"
          value={newPassword}
          autoComplete="new-password"
          onChange={setNewPassword}
        />
        <PasswordField
          label="New password again"
          value={confirmation}
          autoComplete="new-password"
          onChange={setConfirmation}
        />
      </div>
      <Button className="max-sm:w-full" type="submit" disabled={state.status === 'saving'}>
        {state.status === 'saving' ? 'Saving…' : 'Change password'}
      </Button>
    </form>
  )
}

export default ChangePasswordForm
