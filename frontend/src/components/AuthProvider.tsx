import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

import { getCurrentUser, login, logout, resetPassword as submitReset } from '../api/auth'
import { ApiError, isAbortError, setSessionExpiredHandler } from '../api/client'
import { AuthContext } from '../lib/auth'
import type { AuthState } from '../lib/auth'

const SIGNED_OUT: AuthState = { status: 'signedOut' }

function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const checking = state.status === 'loading'

  useEffect(() => {
    if (!checking) return
    const controller = new AbortController()

    getCurrentUser(controller.signal)
      .then((user) => {
        if (!controller.signal.aborted) setState(user ? { status: 'signedIn', user } : SIGNED_OUT)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return
        setState({
          status: 'unavailable',
          message: error instanceof ApiError ? error.message : 'Could not check your session.',
          retry: () => setState({ status: 'loading' }),
        })
      })

    return () => controller.abort()
  }, [checking])

  useEffect(() => {
    setSessionExpiredHandler(() => setState({ status: 'signedOut', reason: 'expired' }))
    return () => setSessionExpiredHandler(null)
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const user = await login(email, password)
    setState({ status: 'signedIn', user })
  }, [])

  const signOut = useCallback(async () => {
    await logout()
    setState({ status: 'signedOut', reason: 'choseTo' })
  }, [])

  const resetPassword = useCallback(async (token: string, newPassword: string) => {
    await submitReset(token, newPassword)
    setState(SIGNED_OUT)
  }, [])

  const auth = useMemo(
    () => ({ state, signIn, signOut, resetPassword }),
    [state, signIn, signOut, resetPassword],
  )

  return <AuthContext value={auth}>{children}</AuthContext>
}

export default AuthProvider
