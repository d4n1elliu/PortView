import type { Holding } from '../api/types'
import { formatQuantity } from '../lib/format'
import { findOversold } from '../lib/holdings'
import Alert from './ui/Alert'
import TickerLink from './TickerLink'

function OversoldWarning({ holdings }: { holdings: Holding[] }) {
  const oversold = findOversold(holdings)
  if (oversold.length === 0) return null

  return (
    <Alert variant="warning">
      <p>
        Some sales exceeded the units held at the time. Total P&amp;L is unavailable until the
        trades are corrected. Returns include only the units held and their share of the fees.
      </p>
      <ul className="mt-1">
        {oversold.map(({ ticker, oversold_quantity }) => (
          <li key={ticker}>
            Review trades for <TickerLink ticker={ticker} /> · {formatQuantity(oversold_quantity)}{' '}
            {Number(oversold_quantity) === 1 ? 'unit' : 'units'} oversold
          </li>
        ))}
      </ul>
    </Alert>
  )
}

export default OversoldWarning
