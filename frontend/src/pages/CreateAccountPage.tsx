import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'

import { completeRegistration, requestRegistration } from '../api/auth'
import { ApiError, messageFrom } from '../api/client'
import ActionIcon from '../components/ui/ActionIcon'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import PasswordField from '../components/ui/PasswordField'
import TextField from '../components/ui/TextField'
import { MIN_PASSWORD_LENGTH } from '../config'
import { useEmailLink } from '../hooks/useEmailLink'
import AuthLayout from '../layouts/AuthLayout'
import { useAuth } from '../lib/auth'
import { newPasswordProblem } from '../lib/passwords'
import { HEADER_LINK } from '../lib/styles'
import { HOME, ROUTES } from '../routes'

function AccountCard({ title, children }: { title: string; children: ReactNode }) {
  const { state } = useLocation()
  return (
    <AuthLayout title={title} preserveForm>
      <div className="space-y-4 text-sm leading-relaxed text-slate-700">
        {children}
        <Link to={ROUTES.login} state={state?.destination} className={HEADER_LINK + ' w-full'}>
          Back to sign in
        </Link>
      </div>
    </AuthLayout>
  )
}

function RequestLink() {
  const { state } = useLocation()
  const [email, setEmail] = useState<string>(typeof state?.email === 'string' ? state.email : '')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (status === 'sending') return
    setError('')
    setStatus('sending')
    try {
      await requestRegistration(email.trim())
      setStatus('sent')
    } catch (thrown) {
      setError(messageFrom(thrown, 'Could not request a verification link. Please try again.'))
      setStatus('idle')
    }
  }

  return (
    <AccountCard title={status === 'sent' ? 'Check your email' : 'Create account'}>
      {status === 'sent' ? (
        <>
          <Alert variant="info">
            If this address is available, you’ll receive a link to finish creating your account. It
            expires in 30 minutes.
          </Alert>
          <p>
            Already have an account? Sign in instead. Otherwise, check your spam folder or wait two
            minutes before requesting another link.
          </p>
          <Button variant="secondary" className="w-full" onClick={() => setStatus('idle')}>
            Request another link
          </Button>
        </>
      ) : (
        <form className="space-y-5" onSubmit={submit} aria-busy={status === 'sending'}>
          <p>
            Start with an empty portfolio for sample data. Verify your email first, then choose your
            display name and password.
          </p>
          {error && <Alert variant="error">{error}</Alert>}
          <TextField
            label="Email"
            type="email"
            value={email}
            autoComplete="email"
            onChange={setEmail}
            maxLength={254}
            autoFocus
          />
          <Button type="submit" className="min-h-11 w-full" disabled={status === 'sending'}>
            {status === 'sending' ? 'Sending…' : 'Send verification link'}
          </Button>
        </form>
      )}
      <Link to={ROUTES.demo} state={state?.destination} className={HEADER_LINK + ' w-full'}>
        <ActionIcon name="explore" /> Explore demo
      </Link>
    </AccountCard>
  )
}

function ChoosePassword({ token, restart }: { token: string; restart: () => void }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'invalid'>('idle')
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (status === 'saving') return
    const problem = newPasswordProblem(password, confirmation)
    if (!name.trim() || problem) {
      setError(!name.trim() ? 'Enter a display name.' : (problem ?? ''))
      return
    }
    setError('')
    setStatus('saving')
    try {
      await completeRegistration({ token, name: name.trim(), password })
      setPassword('')
      setConfirmation('')
      setStatus('saved')
    } catch (thrown) {
      setError(messageFrom(thrown, 'Could not create your account. Please try again.'))
      setStatus(thrown instanceof ApiError && thrown.status === 400 ? 'invalid' : 'idle')
    }
  }

  if (status === 'saved') {
    return (
      <AuthLayout title="Account created">
        <Alert variant="success">
          Sign in with your verified email and new password to get started.
        </Alert>
        <Link to={ROUTES.login} replace className={HEADER_LINK + ' w-full'}>
          Sign in
        </Link>
      </AuthLayout>
    )
  }

  if (!token || status === 'invalid') {
    return (
      <AccountCard title="Create account">
        <Alert variant="error">
          {error || 'This verification link is incomplete. Request a new link.'}
        </Alert>
        <Button className="w-full" onClick={restart}>
          Request a new link
        </Button>
      </AccountCard>
    )
  }

  return (
    <AccountCard title="Finish creating your account">
      <form className="space-y-4" onSubmit={submit} aria-busy={status === 'saving'}>
        <p>Choose a password with at least {MIN_PASSWORD_LENGTH} characters.</p>
        {error && <Alert variant="error">{error}</Alert>}
        <TextField
          label="Display name"
          type="text"
          value={name}
          autoComplete="nickname"
          maxLength={100}
          onChange={setName}
        />
        <PasswordField
          label="Password"
          value={password}
          autoComplete="new-password"
          maxLength={1024}
          onChange={setPassword}
        />
        <PasswordField
          label="Confirm password"
          value={confirmation}
          autoComplete="new-password"
          maxLength={1024}
          onChange={setConfirmation}
        />
        <p>
          Use fictional portfolio data only. Review the Privacy Policy and Terms of Use below before
          creating your account.
        </p>
        <Button type="submit" className="min-h-11 w-full" disabled={status === 'saving'}>
          {status === 'saving' ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AccountCard>
  )
}

export default function CreateAccountPage() {
  const { state } = useAuth()
  const { token, clearing, clearToken } = useEmailLink()
  if (clearing) return null
  if (state.status === 'signedIn') {
    return (
      <AuthLayout title="You’re signed in">
        <p>
          Sign out before creating another account. If you followed an email link, open it again
          after signing out.
        </p>
        <Link className={HEADER_LINK + ' w-full'} to={HOME}>
          Go to dashboard
        </Link>
      </AuthLayout>
    )
  }
  return token === undefined ? (
    <RequestLink />
  ) : (
    <ChoosePassword token={token} restart={clearToken} />
  )
}
