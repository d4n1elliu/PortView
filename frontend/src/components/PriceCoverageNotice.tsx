import type { HistoricalPriceCoverage } from '../api/types'
import Alert from './ui/Alert'

export default function PriceCoverageNotice({
  unpriced = [],
  carried_forward = [],
}: HistoricalPriceCoverage) {
  if (!unpriced.length && !carried_forward.length) return null
  return (
    <Alert variant={unpriced.length ? 'warning' : 'info'}>
      {unpriced.length > 0 && (
        <p>
          <strong>Priced holdings only.</strong> Some valuations excluded holdings without a closing
          price ({unpriced.join(', ')}).
        </p>
      )}
      {carried_forward.length > 0 && (
        <p>Some valuations used earlier closes for {carried_forward.join(', ')}.</p>
      )}
    </Alert>
  )
}
