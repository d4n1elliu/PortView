import { Navigate, Outlet, useLocation } from 'react-router'

import NotificationProvider from '../features/notifications/NotificationProvider'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { MUTED_TEXT } from '../lib/styles'
import { ROUTES, returnPage } from '../routes'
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
  const page = choseToSignOut ? undefined : returnPage({ from: pathname, search, hash })
  const target = page && new URL(page.path, window.location.origin)
  const returnTo: LoginState | undefined = target && {
    from: target.pathname,
    search: target.search,
    hash: target.hash,
  }
  return <Navigate to={ROUTES.login} replace state={returnTo} />
}

export default RequireAuth
