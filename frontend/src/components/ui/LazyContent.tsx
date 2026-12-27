import { Suspense } from 'react'
import type { ReactNode } from 'react'

import ErrorBoundary from './ErrorBoundary'

interface Props {
  children: ReactNode
  loading: ReactNode
  error: ReactNode
}

export default function LazyContent({ children, loading, error }: Props) {
  return (
    <ErrorBoundary fallback={error}>
      <Suspense fallback={loading}>{children}</Suspense>
    </ErrorBoundary>
  )
}
