import { Navigate, Outlet, useLocation } from 'react-router'

import { useAuth } from '../lib/auth'
import { ROUTES } from '../routes'
import type { LoginState } from '../routes'

function RequireAuth() {
  const { state } = useAuth()
  const { pathname, search } = useLocation()

  if (state.status === 'signedIn') return <Outlet />

  // An explicit sign-out clears the return destination.
  const choseToSignOut = state.status === 'signedOut' && state.reason === 'choseTo'
  const returnTo: LoginState | undefined = choseToSignOut
    ? undefined
    : {
        from: pathname,
        search: pathname === ROUTES.reports ? search : undefined,
      }
  return <Navigate to={ROUTES.login} replace state={returnTo} />
}

export default RequireAuth
