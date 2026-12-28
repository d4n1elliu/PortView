import { useEffect, useState } from 'react'
import { messageFrom } from '../api/client'
import { previewTrade, recordTrade } from '../api/trades'
import type { EntryPreview, Security, Trade, TradeFields, TradeSide } from '../api/types'
import { useToday } from '../hooks/useToday'
import { formatCount, formatCurrency, formatProfit } from '../lib/format'
import { MUTED_TEXT, TEXT_INPUT } from '../lib/styles'
import Alert from './ui/Alert'
import Button from './ui/Button'
import ReviewDialog from './ReviewDialog'

interface Props {
  initialTicker?: string
  securities: Security[]
  onClose: () => void
  onSaved: (trade: Trade) => void
}

function Impact({ preview }: { preview: EntryPreview }) {
  const { currency, gross, cash_change, saved_matches } = preview
  return (
    <>
      <dl className="grid gap-3 rounded-md bg-slate-50 p-4 sm:grid-cols-2" aria-live="polite">
        <div>
          <dt className="text-slate-600">Trade value ({currency})</dt>
          <dd className="break-words text-lg font-semibold">{formatCurrency(gross, currency)}</dd>
        </div>
        <div>
          <dt className="text-slate-600">Cash change after fees ({currency})</dt>
          <dd className="break-words text-lg font-semibold">
            {formatProfit(cash_change, currency)}
          </dd>
        </div>
      </dl>
      {saved_matches > 0 && (
        <Alert variant="warning">
          Found {formatCount(saved_matches, 'matching trade', 'matching trades')} in the ledger.
          <label className="mt-2 flex items-center gap-2 font-medium">
            <input type="checkbox" name="allow_match" required />
            This is a separate trade
          </label>
        </Alert>
      )}
    </>
  )
}

export default function TradeEntry({ securities, initialTicker = '', onClose, onSaved }: Props) {
  const today = useToday()
  const [input, setInput] = useState<TradeFields>({
    trade_date: today,
    ticker: initialTicker,
    side: 'BUY',
    quantity: '',
    price: '',
    fees: '0',
  })
  const [preview, setPreview] = useState<EntryPreview>()
  const [error, setError] = useState('')
  const security = securities.find((row) => row.ticker === input.ticker.trim().toUpperCase())
  const ready = !!(security && input.trade_date && input.quantity.trim() && input.price.trim())

  function update(changes: Partial<TradeFields>) {
    setInput({ ...input, ...changes })
    setPreview(undefined)
    setError('')
  }

  useEffect(() => {
    if (!ready) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const result = await previewTrade(input, controller.signal)
        if (!controller.signal.aborted) setPreview(result)
      } catch (err) {
        if (!controller.signal.aborted) setError(messageFrom(err, 'Could not check the trade.'))
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [input, ready])

  return (
    <ReviewDialog
      title="Record trade"
      fixedActions
      action="Save trade"
      reason={false}
      saveDisabled={!preview}
      onClose={onClose}
      onSave={async (data) => {
        if (!preview) return
        try {
          onSaved(await recordTrade(input, preview.review, data.has('allow_match')))
        } catch (err) {
          update({})
          throw err
        }
      }}
    >
      <p className={MUTED_TEXT}>Record a completed buy or sell. PortView won’t place an order.</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="min-w-0">
          Ticker
          <input
            className={TEXT_INPUT + ' mt-1 uppercase'}
            list="trade-tickers"
            name="ticker"
            autoComplete="off"
            placeholder="Search tickers"
            value={input.ticker}
            onChange={(e) => update({ ticker: e.target.value })}
            required
          />
          <datalist id="trade-tickers">
            {securities.map((row) => (
              <option key={row.ticker} value={row.ticker} label={row.name} />
            ))}
          </datalist>
        </label>
        <label className="min-w-0">
          Trade date
          <input
            className={TEXT_INPUT + ' mt-1'}
            type="date"
            name="trade_date"
            max={today}
            value={input.trade_date}
            onChange={(e) => update({ trade_date: e.target.value })}
            required
          />
        </label>
        <label>
          Side
          <select
            className={TEXT_INPUT + ' mt-1'}
            name="side"
            value={input.side}
            onChange={(e) => update({ side: e.target.value as TradeSide })}
          >
            <option value="BUY">Buy</option>
            <option value="SELL">Sell</option>
          </select>
        </label>
        {(['quantity', 'price', 'fees'] as const).map((key, index) => (
          <label key={key}>
            {['Quantity', 'Unit price', 'Brokerage fees'][index]}
            <input
              className={TEXT_INPUT + ' mt-1'}
              name={key}
              inputMode="decimal"
              placeholder={key === 'quantity' ? 'Units' : '0.00'}
              value={input[key]}
              onChange={(e) => update({ [key]: e.target.value })}
              required={key !== 'fees'}
            />
          </label>
        ))}
      </div>
      {security ? (
        <p className="font-medium">
          {security.name} · {security.currency}
        </p>
      ) : (
        input.ticker && <p className="text-amber-800">Choose a ticker from the catalogue.</p>
      )}
      {error ? (
        <div className="space-y-2">
          <Alert variant="error">{error}</Alert>
          <Button variant="secondary" onClick={() => update({})}>
            Check again
          </Button>
        </div>
      ) : preview ? (
        <Impact preview={preview} />
      ) : (
        <p className={MUTED_TEXT} role="status">
          {ready ? 'Checking trade…' : 'Enter the trade details to preview the cash change.'}
        </p>
      )}
    </ReviewDialog>
  )
}
