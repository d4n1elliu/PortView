import type { Trade, TradeSide } from '../api/types'
import { formatCurrency, formatDate, formatQuantity } from '../lib/format'
import { formatTradePrice } from '../lib/trades'
import Badge from './ui/Badge'
import type { BadgeTone } from './ui/Badge'
import DataTable from './ui/DataTable'
import type { Column } from './ui/DataTable'
import TickerLink from './TickerLink'

const SIDE_TONES: Record<TradeSide, BadgeTone> = { BUY: 'positive', SELL: 'negative' }

const COLUMNS: Column<Trade>[] = [
  {
    header: 'ID',
    render: (row) => (row.voided_at ? <Badge tone="neutral">{row.id} · Voided</Badge> : row.id),
  },
  {
    header: 'Date',
    render: (trade) => formatDate(trade.trade_date),
    className: 'whitespace-nowrap',
  },
  {
    header: 'Ticker',
    render: (trade) => <TickerLink ticker={trade.ticker} />,
  },
  { header: 'Security', render: (trade) => trade.security_name, className: 'text-slate-600' },
  {
    header: 'Side',
    render: (trade) => <Badge tone={SIDE_TONES[trade.side]}>{trade.side}</Badge>,
  },
  {
    header: 'Quantity',
    align: 'right',
    render: (trade) => formatQuantity(trade.quantity),
  },
  {
    header: 'Price',
    align: 'right',
    render: (trade) => formatTradePrice(trade.price, trade.currency),
  },
  {
    header: 'Fees',
    align: 'right',
    render: (trade) => formatCurrency(trade.fees, trade.currency),
  },
]

export default function TradeTable({ trades }: { trades: Trade[] }) {
  return (
    <DataTable
      label="Trade records"
      columns={COLUMNS}
      rows={trades}
      getRowKey={(trade) => trade.id}
    />
  )
}
