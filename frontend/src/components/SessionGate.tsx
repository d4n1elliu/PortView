import type { ReactNode } from 'react'

import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { MUTED_TEXT } from '../lib/styles'

function SessionGate({ children }: { children: ReactNode }) {
  const { state } = useAuth()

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
