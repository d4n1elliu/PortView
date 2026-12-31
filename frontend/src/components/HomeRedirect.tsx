import type { ReactNode } from 'react'
import { Navigate } from 'react-router'

import { useAuth } from '../lib/auth'
import { HOME, ROUTES } from '../routes'

function HomeRedirect({ children }: { children?: ReactNode }) {
  const { state } = useAuth()
  if (state.status === 'signedIn') return <Navigate to={HOME} replace />
  return children ?? <Navigate to={ROUTES.login} replace />
}

export default HomeRedirect
