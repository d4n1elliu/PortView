import { lazy } from 'react'

import { MUTED_TEXT } from '../../lib/styles'
import Alert from './Alert'
import type { ChartProps } from './ChartCanvas'
import LazyContent from './LazyContent'

const ChartCanvas = lazy(() => import('./ChartCanvas'))

export default function Chart({ option, label, height = 320 }: ChartProps) {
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
