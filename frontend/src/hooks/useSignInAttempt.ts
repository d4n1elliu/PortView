import { useRef, useState } from 'react'

import { login, verifyLogin } from '../api/auth'
import type { VerificationChallenge, VerifiedLogin } from '../api/auth'
import { ApiError, messageFrom } from '../api/client'
import { useAuth } from '../lib/auth'
import { factorProof } from '../lib/passkeys'
import { useCountdown } from './useCountdown'

export function useSignInAttempt() {
  const { signIn } = useAuth()
  const [challenge, setChallenge] = useState<VerificationChallenge | null>(null)
  const [recovered, setRecovered] = useState<VerifiedLogin | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [failures, setFailures] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const inFlight = useRef(false)
  const [lockSecondsLeft, startLock] = useCountdown()
  const [wasLocked, setWasLocked] = useState(false)
  const locked = lockSecondsLeft > 0

  function restart() {
    setChallenge(null)
    setError(null)
  }

  async function run(action: () => Promise<void>) {
    if (inFlight.current || locked) return null
    inFlight.current = true
    setSubmitting(true)
    try {
      await action()
      setError(null)
      setWasLocked(false)
      return true
    } catch (error) {
      // A cancelled device prompt leaves the challenge usable. A server rejection spends it.
      if (error instanceof ApiError) setChallenge(null)
      setError(messageFrom(error, 'Could not sign in.'))
      const wait = error instanceof ApiError ? error.retryAfterSeconds : null
      if (wait !== null) startLock(wait)
      setWasLocked(wait !== null)
      setFailures((count) => count + 1)
      return false
    } finally {
      setSubmitting(false)
      inFlight.current = false
    }
  }

  function attempt(email: string, password: string) {
    return run(async () => {
      const result = await login(email, password)
      if ('authentication_options' in result) setChallenge(result)
      else signIn(result)
    })
  }

  function verify(code?: string) {
    if (!challenge) return
    void run(async () => {
      const result = await verifyLogin(await factorProof(challenge, code))
      setChallenge(null)
      if (result.replacement_code) setRecovered(result)
      else signIn(result.user)
    })
  }

  return {
    attempt,
    verify,
    restart,
    challenge,
    replacement: recovered?.replacement_code,
    continueAfterRecovery: () => recovered && signIn(recovered.user),
    submitting,
    error,
    failures,
    lockSecondsLeft,
    lockEnded: wasLocked && !locked,
  }
}
