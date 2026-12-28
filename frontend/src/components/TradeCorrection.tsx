import type { Trade } from '../api/types'
import { correctTrade } from '../api/trades'
import { useToday } from '../hooks/useToday'
import { formatDate, formatCurrency, formatQuantity } from '../lib/format'
import { TEXT_INPUT } from '../lib/styles'
import { formatTradePrice } from '../lib/trades'
import ReviewDialog from './ReviewDialog'

interface Props {
  trade: Trade
  tickers: string[]
  onClose: () => void
  onChanged: () => void
}

export function TradeSummary({ trade }: { trade: Trade }) {
  return (
    <p className="rounded-md bg-slate-50 p-3 text-slate-700">
      {formatDate(trade.trade_date)} · {trade.side} {formatQuantity(trade.quantity)} {trade.ticker}{' '}
      at {formatTradePrice(trade.price, trade.currency)} · Fees{' '}
      {formatCurrency(trade.fees, trade.currency)} ({trade.currency})
    </p>
  )
}

export default function TradeCorrection({ trade, tickers, onClose, onChanged }: Props) {
  const today = useToday()
  return (
    <ReviewDialog
      title={'Correct trade #' + trade.id}
      fixedActions
      action="Save correction"
      onClose={onClose}
      onSave={async (data) => {
        await correctTrade(trade, data)
        onChanged()
      }}
    >
      <TradeSummary trade={trade} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label>
          Date
          <input
            className={TEXT_INPUT}
            type="date"
            name="trade_date"
            max={today}
            defaultValue={trade.trade_date}
            required
          />
        </label>
        <label>
          Ticker
          <select name="ticker" defaultValue={trade.ticker} className={TEXT_INPUT}>
            {[...new Set([trade.ticker, ...tickers])].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Side
          <select name="side" defaultValue={trade.side} className={TEXT_INPUT}>
            <option>BUY</option>
            <option>SELL</option>
          </select>
        </label>
        {(['quantity', 'price', 'fees'] as const).map((key, i) => (
          <label key={key}>
            {['Quantity', 'Price', 'Fees'][i]}
            <input
              name={key}
              className={TEXT_INPUT}
              inputMode="decimal"
              required
              defaultValue={trade[key]}
            />
          </label>
        ))}
      </div>
    </ReviewDialog>
  )
}
