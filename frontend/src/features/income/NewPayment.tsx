import { useState } from 'react'

import type { Security } from '../../api/types'
import ReviewDialog from '../../components/ReviewDialog'
import { useToday } from '../../hooks/useToday'
import { MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import { recordPayment } from './api'
import type { Payment } from './api'

interface Props {
  securities: Security[]
  initialTicker: string
  onClose: () => void
  onSaved: (payment: Payment) => void
}

export default function NewPayment({ securities, initialTicker, onClose, onSaved }: Props) {
  const [ticker, setTicker] = useState(initialTicker)
  const currency = securities.find((s) => s.ticker === ticker)?.currency
  const today = useToday()
  return (
    <ReviewDialog
      title="Record income"
      action="Save payment"
      onClose={onClose}
      reason={false}
      onSave={async (data) => {
        onSaved(await recordPayment(data))
      }}
    >
      <p className={MUTED_TEXT}>
        Enter the total cash received after deductions. Use the amount from your statement for the
        whole position.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Security
          <select
            name="ticker"
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            required
            className={TEXT_INPUT}
          >
            <option value="">Choose a ticker</option>
            {securities.map((s) => (
              <option key={s.ticker} value={s.ticker}>
                {s.ticker} · {s.currency}
              </option>
            ))}
          </select>
        </label>
        <label>
          Payment type
          <select name="kind" className={TEXT_INPUT}>
            <option value="dividend">Dividend</option>
            <option value="distribution">Distribution</option>
          </select>
        </label>
        <label>
          Payment date
          <input
            required
            type="date"
            max={today}
            defaultValue={today}
            name="paid_on"
            className={TEXT_INPUT}
          />
        </label>
        <label>
          Net cash received{currency ? ' (' + currency + ')' : ''}
          <input
            required
            name="amount"
            type="number"
            inputMode="decimal"
            min="0.01"
            max="9999999999999999.99"
            step="0.01"
            placeholder="0.00"
            className={TEXT_INPUT}
          />
        </label>
      </div>
    </ReviewDialog>
  )
}
