import { Navigate, Outlet, useLocation } from 'react-router'

import NotificationProvider from '../features/notifications/NotificationProvider'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { MUTED_TEXT } from '../lib/styles'
import { ROUTES, savedViewId } from '../routes'
import type { LoginState } from '../routes'
import LazyContent from './ui/LazyContent'
import LoadError from './ui/LoadError'

function RequireAuth() {
  const { state } = useAuth()
  const { pathname, search, hash } = useLocation()

  if (state.status === 'signedIn') {
    return (
      <NotificationProvider key={state.user.email}>
        <LazyContent
          key={pathname}
          loading={
            <PageLayout>
              <p role="status" className={MUTED_TEXT}>
                Loading page…
              </p>
            </PageLayout>
          }
          error={
            <PageLayout>
              <LoadError
                message="This page couldn’t load. Retrying will reload PortView."
                onRetry={() => window.location.reload()}
              />
            </PageLayout>
          }
        >
          <Outlet />
        </LazyContent>
      </NotificationProvider>
    )
  }

  // An explicit sign-out clears the return destination.
  const choseToSignOut = state.status === 'signedOut' && state.reason === 'choseTo'
  const view = (pathname === ROUTES.holdings || pathname === ROUTES.trades) && savedViewId(search)
  const returnTo: LoginState | undefined = choseToSignOut
    ? undefined
    : {
        from: pathname,
        hash:
          pathname === ROUTES.account &&
          (hash === '#health-alerts' || hash === '#security-activity')
            ? hash
            : undefined,
        search: view ? '?view=' + view : pathname === ROUTES.reports ? search : undefined,
      }
  return <Navigate to={ROUTES.login} replace state={returnTo} />
}

export default RequireAuth
