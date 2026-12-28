import { useState } from 'react'

import type { Security } from '../../api/types'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import { useToday } from '../../hooks/useToday'
import { saveFile } from '../../lib/download'
import { MUTED_TEXT, TEXT_INPUT } from '../../lib/styles'
import type { TransferKind } from '../cash/api'
import type { PaymentFilters } from '../income/api'
import { exportLedger } from './api'

type Props = (
  | {
      ledger: 'cash'
      currencies: string[]
      asOf: string
      dateFrom: string
      kind: TransferKind | ''
    }
  | ({ ledger: 'income'; securities: Security[]; asOf?: string } & PaymentFilters)
) & {
  currency: string
  onClose: () => void
}

export default function LedgerExport(props: Props) {
  const today = useToday()
  const cash = props.ledger === 'cash'
  const year = !cash && props.year ? props.year.padStart(4, '0') : ''
  const latest = cash || (props.asOf && props.asOf > today) ? props.asOf : today
  const currencies = cash
    ? props.currencies
    : [...new Set(props.securities.map((s) => s.currency))].sort()
  const [currency, setCurrency] = useState(props.currency)
  const [ticker, setTicker] = useState(cash ? '' : props.ticker)
  const [kind, setKind] = useState(props.kind)
  const [start, setStart] = useState(cash ? props.dateFrom : year ? year + '-01-01' : '')
  const [end, setEnd] = useState(
    props.asOf ?? (year && year < today.slice(0, 4) ? year + '-12-31' : ''),
  )
  const selected = !cash && props.securities.find((s) => s.ticker === ticker)
  const error =
    end && start > end
      ? 'Choose a start date on or before the end date.'
      : selected && currency && currency !== selected.currency
        ? ticker +
          ' pays income in ' +
          selected.currency +
          '. Choose that currency or all currencies.'
        : ''

  async function download() {
    const file = await exportLedger(props.ledger, {
      date_from: start,
      date_to: end,
      currency,
      ticker,
      kind: kind || undefined,
    })
    if (!file.size) {
      throw new Error(
        cash ? 'No transfers match these filters.' : 'No payments match these filters.',
      )
    }
    if (file.type.split(';')[0] !== 'text/csv')
      throw new Error('Could not download the CSV. Try again.')
    saveFile(file, cash ? 'portview-cash-transfers.csv' : 'portview-income-payments.csv')
  }

  return (
    <ReviewDialog
      title={cash ? 'Export cash transfers' : 'Export income payments'}
      action="Download CSV"
      busyLabel="Preparing CSV…"
      failureMessage="Could not download the CSV."
      reason={false}
      fixedActions
      saveDisabled={!!error}
      onClose={props.onClose}
      onSave={download}
    >
      <p className={MUTED_TEXT}>
        {cash
          ? 'Download deposits and withdrawals with their references. Trades and income are excluded.'
          : 'Download dividends and distributions in each security’s currency.'}{' '}
        Includes active entries from every page.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          From (optional)
          <input
            type="date"
            className={TEXT_INPUT + ' mt-1'}
            max={latest}
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label>
          {cash || end ? 'To' : 'To (defaults to today)'}
          <input
            type="date"
            className={TEXT_INPUT + ' mt-1'}
            max={latest}
            required={cash}
            value={end}
            onChange={(event) => setEnd(event.target.value)}
          />
        </label>
        <label>
          Currency
          <select
            className={TEXT_INPUT + ' mt-1'}
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            <option value="">All currencies</option>
            {currencies.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        {!cash && (
          <label>
            Ticker
            <select
              className={TEXT_INPUT + ' mt-1'}
              value={ticker}
              onChange={(event) => setTicker(event.target.value)}
            >
              <option value="">All tickers</option>
              {props.securities.map((s) => (
                <option key={s.ticker}>{s.ticker}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          {cash ? 'Transfer type' : 'Payment type'}
          <select
            className={TEXT_INPUT + ' mt-1'}
            value={kind}
            onChange={(event) => setKind(event.target.value as typeof kind)}
          >
            <option value="">All types</option>
            {cash ? (
              <>
                <option value="deposit">Deposit</option>
                <option value="withdrawal">Withdrawal</option>
              </>
            ) : (
              <>
                <option value="dividend">Dividend</option>
                <option value="distribution">Distribution</option>
              </>
            )}
          </select>
        </label>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
    </ReviewDialog>
  )
}
