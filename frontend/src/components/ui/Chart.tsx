import { lazy, useEffect, useRef, useState } from 'react'

import { MUTED_TEXT } from '../../lib/styles'
import Alert from './Alert'
import type { ChartProps } from './ChartCanvas'
import LazyContent from './LazyContent'

const ChartCanvas = lazy(() => import('./ChartCanvas'))

export default function Chart({ option, label, height = 320 }: ChartProps) {
  const placeholder = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    if (ready || !placeholder.current) return
    const show = () => setReady(true)
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) show()
      },
      { rootMargin: '400px 0px' },
    )
    observer.observe(placeholder.current)
    window.addEventListener('beforeprint', show)
    return () => {
      observer.disconnect()
      window.removeEventListener('beforeprint', show)
    }
  }, [ready])

  if (!ready) return <div aria-hidden="true" ref={placeholder} style={{ height }} />

  return (
    <LazyContent
      loading={
        <div role="status" className={MUTED_TEXT} style={{ height }}>
          Loading chart…
        </div>
      }
      error={
        <Alert variant="warning">
          Couldn’t load the chart for {label}. Reload the page to try again.
        </Alert>
      }
    >
      <ChartCanvas option={option} label={label} height={height} />
    </LazyContent>
  )
}
