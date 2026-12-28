import type { ReactNode } from 'react'

import { Link } from 'react-router'

import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { HEADER_LINK, MUTED_TEXT } from '../lib/styles'
import { ROUTES } from '../routes'
import LoadError from './ui/LoadError'

function SessionGate({ children }: { children: ReactNode }) {
  const { state } = useAuth()

  if (state.status === 'unavailable') {
    return (
      <PageLayout title="Couldn’t check your session">
        <LoadError message={state.message} onRetry={state.retry} />
        <Link to={ROUTES.demo} className={HEADER_LINK}>
          Explore demo
        </Link>
      </PageLayout>
    )
  }

  if (state.status === 'loading') {
    return (
      <PageLayout>
        <p role="status" className={MUTED_TEXT}>
          Loading…
        </p>
      </PageLayout>
    )
  }
  return children
}

export default SessionGate
