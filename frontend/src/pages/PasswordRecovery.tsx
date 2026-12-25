import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

import { requestPasswordReset } from '../api/auth'
import { ApiError, messageFrom } from '../api/client'
import Alert from '../components/Alert'
import Button from '../components/Button'
import Card from '../components/Card'
import PageLayout from '../components/PageLayout'
import PasswordField from '../components/PasswordField'
import TextField from '../components/TextField'
import { MIN_PASSWORD_LENGTH } from '../config'
import { useAuth } from '../lib/auth'
import { newPasswordProblem } from '../lib/passwords'
import { TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

function RecoveryCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <PageLayout>
      <div className="mx-auto mt-12 max-w-md">
        <Card title={title}>
          <div className="space-y-4 text-sm text-slate-700">
            {children}
            <Link to={ROUTES.login} className={`inline-block ${TEXT_LINK}`}>
              Back to sign in
            </Link>
          </div>
        </Card>
      </div>
    </PageLayout>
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
          <button type="button" className={`block ${TEXT_LINK}`} onClick={() => setStatus('idle')}>
            Request another link
          </button>
        </>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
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
          <Button type="submit" disabled={status === 'sending'}>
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
    // Remove the secret from browser history without consuming it.
    if (hash) void navigate(ROUTES.resetPassword, { replace: true })
  }, [hash, navigate])

  // Unmount any previous form until the new link has been removed from the URL.
  // Browsers can reuse the same history key when only the fragment changes.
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
          <Link to={ROUTES.forgotPassword} className={TEXT_LINK}>
            Request a new link
          </Link>
        </p>
      </RecoveryCard>
    )
  }

  return (
    <RecoveryCard title="Reset your password">
      <form className="space-y-4" onSubmit={submit}>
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
        <Button type="submit" disabled={status === 'saving'}>
          {status === 'saving' ? 'Saving…' : 'Reset password'}
        </Button>
      </form>
    </RecoveryCard>
  )
}
