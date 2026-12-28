import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'

import ActionIcon from '../components/ui/ActionIcon'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import PasswordField from '../components/ui/PasswordField'
import TextField from '../components/ui/TextField'
import FactorPrompt from '../features/account/FactorPrompt'
import RecoveryCodes from '../features/account/RecoveryCodes'
import { useSignInAttempt } from '../hooks/useSignInAttempt'
import AuthLayout from '../layouts/AuthLayout'
import { useAuth } from '../lib/auth'
import { formatTimer } from '../lib/format'
import { BUTTON_BASE, FOCUS_OUTLINE, HEADER_LINK } from '../lib/styles'
import { HOME, ROUTES, returnPage } from '../routes'

function LoginPage() {
  const { state } = useAuth()
  const signIn = useSignInAttempt()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const passwordBox = useRef<HTMLInputElement>(null)
  const { state: destination } = useLocation()
  const cameFrom = returnPage(destination)
  const locked = signIn.lockSecondsLeft > 0

  if (state.status === 'signedIn') return <Navigate to={cameFrom?.path ?? HOME} replace />

  if (signIn.replacement) {
    return (
      <AuthLayout title="Save your new recovery code" preserveForm>
        <RecoveryCodes codes={[signIn.replacement]} onDone={signIn.continueAfterRecovery} />
      </AuthLayout>
    )
  }

  if (signIn.challenge) {
    return (
      <AuthLayout title="Verify your sign-in" preserveForm>
        <FactorPrompt
          busy={signIn.submitting}
          error={signIn.error}
          cancelLabel="Back to sign in"
          onCancel={signIn.restart}
          onVerify={signIn.verify}
        />
      </AuthLayout>
    )
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const accepted = await signIn.attempt(email, password)
    if (accepted !== null) setPassword('')
    if (accepted === false) passwordBox.current?.focus()
  }

  return (
    <AuthLayout title="Sign in">
      <form onSubmit={handleSubmit} className="space-y-5" aria-busy={signIn.submitting}>
        <SignInMessage
          // A new key makes screen readers announce the same error again.
          key={signIn.failures}
          error={signIn.error}
          lockEnded={signIn.lockEnded}
          sessionExpired={state.status === 'signedOut' && state.reason === 'expired'}
          redirectedFrom={cameFrom?.label}
        />
        <TextField
          label="Email"
          type="email"
          value={email}
          autoComplete="username"
          onChange={setEmail}
          autoFocus
        />
        <PasswordField
          label="Password"
          value={password}
          autoComplete="current-password"
          onChange={setPassword}
          inputRef={passwordBox}
          labelAction={
            <Link
              to={ROUTES.forgotPassword}
              state={{ email }}
              className={`${BUTTON_BASE} ${FOCUS_OUTLINE} -my-1 min-h-9 px-1 text-blue-800 hover:bg-blue-50 max-sm:min-h-11`}
            >
              Forgot password?
            </Link>
          }
        />
        <Button type="submit" className="min-h-11 w-full" disabled={signIn.submitting || locked}>
          {submitLabel(signIn.submitting, signIn.lockSecondsLeft)}
        </Button>
      </form>
      <div className="space-y-4">
        <p className="flex items-center gap-3 text-sm text-slate-600 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">
          New to PortView?
        </p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-3">
          <Link
            to={ROUTES.createAccount}
            state={{ email, destination }}
            className={HEADER_LINK + ' min-h-11'}
          >
            <ActionIcon name="account" /> Create account
          </Link>
          <Link to={ROUTES.demo} state={destination} className={HEADER_LINK + ' min-h-11'}>
            <ActionIcon name="explore" /> Explore demo
          </Link>
        </div>
      </div>
    </AuthLayout>
  )
}

function submitLabel(submitting: boolean, lockSecondsLeft: number): string {
  if (lockSecondsLeft > 0) return `Try again in ${formatTimer(lockSecondsLeft)}`
  return submitting ? 'Signing in…' : 'Sign in'
}

interface SignInMessageProps {
  error: string | null
  lockEnded: boolean
  sessionExpired: boolean
  redirectedFrom?: string
}

function SignInMessage(props: SignInMessageProps) {
  const { error, lockEnded, sessionExpired, redirectedFrom } = props

  if (lockEnded) return <Alert variant="info">You can try signing in again.</Alert>
  if (error) return <Alert variant="error">{error}</Alert>
  if (sessionExpired) {
    return <Alert variant="warning">Your session has ended. Sign in again to continue.</Alert>
  }
  if (redirectedFrom) return <Alert variant="info">Sign in to view {redirectedFrom}.</Alert>
  return (
    <p className="text-sm text-slate-600">
      Enter your email and password to access your portfolio.
    </p>
  )
}

export default LoginPage
