import { useState } from 'react'

import ReviewDialog from '../../components/ReviewDialog'
import { MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import { recordTransfer, type TransferKind } from './api'

interface Props {
  currency: string
  currencies: string[]
  kind: TransferKind
  asOf: string
  onClose: () => void
  onSaved: (currency: string) => void
}

export default function NewTransfer({ currency, currencies, kind, asOf, onClose, onSaved }: Props) {
  const [withdrawal, setWithdrawal] = useState(kind === 'withdrawal')
  const control = TEXT_INPUT + ' mt-1'
  return (
    <ReviewDialog
      title="Record transfer"
      action="Save transfer"
      reason={false}
      fixedActions
      onClose={onClose}
      onSave={async (data) => {
        const transfer = await recordTransfer(data)
        onSaved(transfer.currency)
      }}
    >
      <p className={MUTED_TEXT}>
        Record a transfer from your statement. No money will move. Trades and income appear
        automatically.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Transfer type
          <select
            className={control}
            name="kind"
            defaultValue={kind}
            onChange={(e) => setWithdrawal(e.target.value === 'withdrawal')}
          >
            <option value="deposit">Deposit</option>
            <option value="withdrawal">Withdrawal</option>
          </select>
        </label>
        <label>
          Transfer currency
          <select className={control} name="currency" defaultValue={currency}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Transfer date
          <input
            className={control}
            name="effective_date"
            type="date"
            required
            defaultValue={asOf}
            max={asOf}
          />
        </label>
        <label>
          Amount
          <input
            className={control}
            name="amount"
            type="number"
            inputMode="decimal"
            required
            min="0.01"
            step="0.01"
            max="9999999999999999.99"
            placeholder="0.00"
          />
        </label>
      </div>
      <label className="block">
        Reference (optional)
        <input
          className={control}
          name="reference"
          maxLength={100}
          placeholder={withdrawal ? 'e.g. Bank transfer' : 'e.g. Opening deposit'}
        />
      </label>
      <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600" aria-live="polite">
        {withdrawal
          ? 'Enter a positive amount. PortView subtracts it from cash on the transfer date.'
          : 'PortView adds this amount to cash on the transfer date.'}
      </p>
    </ReviewDialog>
  )
}
