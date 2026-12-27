import { useState } from 'react'

import type { Security } from '../../api/types'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import { formatCurrency, formatDate } from '../../lib/format'
import { MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import { saveWatch } from './api'
import type { Direction, WatchlistItem } from './api'

interface Props {
  item?: WatchlistItem
  initialTicker: string
  available: Security[]
  onSaved: (ticker: string) => void
  onClose: () => void
}

export default function WatchlistEditor({
  item,
  initialTicker,
  available,
  onSaved,
  onClose,
}: Props) {
  const [ticker, setTicker] = useState(initialTicker)
  const [direction, setDirection] = useState<Direction | ''>(item?.target?.direction ?? '')
  const currency = item?.currency ?? available.find((s) => s.ticker === ticker)?.currency

  return (
    <ReviewDialog
      title={item ? 'Edit ' + ticker : 'Add to watchlist'}
      action={item ? 'Save changes' : 'Add security'}
      reason={false}
      onClose={onClose}
      onSave={async (data) => {
        const price = String(data.get('price') ?? '').trim()
        if (direction && (!/^\d{0,12}(?:\.\d{1,6})?$/.test(price) || Number(price) <= 0)) {
          throw new Error('Enter a positive price with up to 12 whole digits and 6 decimal places.')
        }
        await saveWatch(ticker, direction ? { direction, price } : null)
        onSaved(ticker)
      }}
    >
      {item ? (
        <p className={MUTED_TEXT + ' wrap-anywhere'}>
          {item.name} · {item.currency}
          {item.close && ' · Last close ' + formatCurrency(item.close, item.currency, 6)}
          {item.price_date && ' on ' + formatDate(item.price_date)}
        </p>
      ) : (
        <label className="block font-medium">
          Security
          <select
            className={TEXT_INPUT + ' mt-1'}
            required
            value={ticker}
            onChange={(event) => setTicker(event.target.value)}
          >
            <option value="">Choose a security</option>
            {available.map((s) => (
              <option key={s.ticker} value={s.ticker}>
                {s.ticker} · {s.name} ({s.currency})
              </option>
            ))}
          </select>
        </label>
      )}
      {item?.status === 'review' && (
        <Alert variant="warning">
          A split or consolidation changed since you saved this target. Check the price per unit
          before saving to resume tracking.
        </Alert>
      )}
      {item && direction && item.price_status !== 'current' && (
        <Alert variant="warning">
          {item.price_status === 'stale' ? 'The last close is stale.' : 'No close is available.'}{' '}
          You can save a target now. Tracking will resume when a current price is available.
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="font-medium">
          Closing price
          <select
            className={TEXT_INPUT + ' mt-1'}
            value={direction}
            onChange={(event) => setDirection(event.target.value as Direction | '')}
          >
            <option value="">Watch without a target</option>
            <option value="at_or_above">At or above</option>
            <option value="at_or_below">At or below</option>
          </select>
        </label>
        {direction && (
          <label className="font-medium">
            Target price{currency && ' (' + currency + ')'}
            <input
              key={ticker}
              className={TEXT_INPUT + ' mt-1 tabular-nums'}
              name="price"
              inputMode="decimal"
              required
              placeholder="0.00"
              defaultValue={item?.target?.price}
            />
          </label>
        )}
      </div>
      <p className={MUTED_TEXT}>
        {item?.target && !direction
          ? 'Saving clears your target and keeps this security on your watchlist.'
          : 'Only you can see this watchlist. Targets use daily closing prices and appear on your dashboard when reached.'}
      </p>
    </ReviewDialog>
  )
}
