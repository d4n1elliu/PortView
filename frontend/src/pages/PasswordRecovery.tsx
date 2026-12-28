import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

import { requestPasswordReset } from '../api/auth'
import { ApiError, messageFrom } from '../api/client'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import PasswordField from '../components/ui/PasswordField'
import TextField from '../components/ui/TextField'
import { MIN_PASSWORD_LENGTH } from '../config'
import AuthLayout from '../layouts/AuthLayout'
import { useAuth } from '../lib/auth'
import { newPasswordProblem } from '../lib/passwords'
import { TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

function RecoveryCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <AuthLayout title={title}>
      <div className="space-y-4 text-sm text-slate-700">
        {children}
        <Link
          to={ROUTES.login}
          className={`inline-flex min-h-11 items-center gap-2 rounded underline-offset-4 ${TEXT_LINK}`}
        >
          Back to sign in
        </Link>
      </div>
    </AuthLayout>
  )
}

export function ForgotPasswordPage() {
  const { state } = useLocation()
  const [email, setEmail] = useState<string>(typeof state?.email === 'string' ? state.email : '')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setStatus('sending')
    try {
      await requestPasswordReset(email.trim())
      setStatus('sent')
    } catch (thrown) {
      setError(messageFrom(thrown, 'Could not request a link. Please try again.'))
      setStatus('idle')
    }
  }

  return (
    <RecoveryCard title={status === 'sent' ? 'Check your email' : 'Forgot password?'}>
      {status === 'sent' ? (
        <>
          <Alert variant="info">
            If this account allows password resets, you’ll receive a link that expires in 30
            minutes.
          </Alert>
          <p>
            Check your spam folder. If the email hasn’t arrived, wait two minutes before requesting
            another link.
          </p>
          <button
            type="button"
            className={`block min-h-11 rounded underline-offset-4 ${TEXT_LINK}`}
            onClick={() => setStatus('idle')}
          >
            Request another link
          </button>
        </>
      ) : (
        <form className="space-y-5" aria-busy={status === 'sending'} onSubmit={submit}>
          <p>Enter the email address you use to sign in to PortView.</p>
          {error && <Alert variant="error">{error}</Alert>}
          <TextField
            label="Email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={setEmail}
            autoFocus
          />
          <Button type="submit" className="w-full min-h-11" disabled={status === 'sending'}>
            {status === 'sending' ? 'Sending…' : 'Send reset link'}
          </Button>
        </form>
      )}
    </RecoveryCard>
  )
}

function tokenFrom(hash: string) {
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? ''
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : ''
}

export function ResetPasswordPage() {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const [token, setToken] = useState(() => tokenFrom(hash))

  useEffect(() => {
    // Keep the token out of browser history.
    if (hash) void navigate(ROUTES.resetPassword, { replace: true })
  }, [hash, navigate])

  // Remount the form when another link opens in the same tab.
  if (hash) {
    const next = tokenFrom(hash)
    if (token !== next) setToken(next)
    return null
  }
  return <ResetForm token={token} />
}

function ResetForm({ token }: { token: string }) {
  const { resetPassword } = useAuth()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'invalid'>('idle')
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    const problem = newPasswordProblem(password, confirmation)
    if (problem) {
      setError(problem)
      return
    }
    setStatus('saving')
    setError('')
    try {
      await resetPassword(token, password)
      setStatus('saved')
      setPassword('')
      setConfirmation('')
    } catch (thrown) {
      const invalid = thrown instanceof ApiError && thrown.status === 400
      setError(messageFrom(thrown, 'Could not reset your password. Please try again.'))
      setStatus(invalid ? 'invalid' : 'idle')
    }
  }

  if (status === 'saved') {
    return (
      <RecoveryCard title="Password updated">
        <Alert variant="success">
          You’ve been signed out on all devices. Sign in with your new password.
        </Alert>
      </RecoveryCard>
    )
  }

  if (!token || status === 'invalid') {
    return (
      <RecoveryCard title="Reset your password">
        <Alert variant="error">
          {error ||
            'This link is incomplete. Open the link in your email again or request a new one.'}
        </Alert>
        <p>
          <Link
            to={ROUTES.forgotPassword}
            className={TEXT_LINK + ' inline-flex min-h-11 items-center rounded underline-offset-4'}
          >
            Request a new link
          </Link>
        </p>
      </RecoveryCard>
    )
  }

  return (
    <RecoveryCard title="Reset your password">
      <form className="space-y-5" aria-busy={status === 'saving'} onSubmit={submit}>
        <p>
          Choose a password with at least {MIN_PASSWORD_LENGTH} characters. This will sign you out
          on all devices.
        </p>
        {error && <Alert variant="error">{error}</Alert>}
        <PasswordField
          label="New password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
        />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          value={confirmation}
          onChange={setConfirmation}
        />
        <Button type="submit" className="w-full min-h-11" disabled={status === 'saving'}>
          {status === 'saving' ? 'Saving…' : 'Reset password'}
        </Button>
      </form>
    </RecoveryCard>
  )
}
