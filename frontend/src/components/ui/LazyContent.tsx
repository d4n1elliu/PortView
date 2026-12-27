import { Component, Suspense } from 'react'
import type { ReactNode } from 'react'

interface Props {
  children: ReactNode
  loading: ReactNode
  error: ReactNode
}

export default class LazyContent extends Component<Props> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    const { children, loading, error } = this.props
    return this.state.failed ? error : <Suspense fallback={loading}>{children}</Suspense>
  }
}
