import { createContext, useContext } from 'react'

import type { User } from '../api/types'

export type AuthState =
  | { status: 'loading' }
  | { status: 'unavailable'; message: string; retry: () => void }
  // A visitor who was never signed in has no reason.
  | { status: 'signedOut'; reason?: 'expired' | 'choseTo' }
  | { status: 'signedIn'; user: User }

interface Auth {
  state: AuthState
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  resetPassword: (token: string, newPassword: string) => Promise<void>
}

export const AuthContext = createContext<Auth | null>(null)

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside AuthProvider.')
  return auth
}
