import type { Trade, TradeSide, TradeSortKey } from '../api/types'
import { formatCurrency, formatDate, formatQuantity } from '../lib/format'
import { formatTradePrice } from '../lib/trades'
import Badge from './ui/Badge'
import type { BadgeTone } from './ui/Badge'
import DataTable from './ui/DataTable'
import type { Column } from './ui/DataTable'
import TickerLink from './TickerLink'
import type { SortBy } from '../lib/sorting'

const SIDE_TONES: Record<TradeSide, BadgeTone> = { BUY: 'positive', SELL: 'negative' }

const COLUMNS: (Column<Trade> & { sortKey?: TradeSortKey })[] = [
  {
    header: 'Date',
    render: (trade) => formatDate(trade.trade_date),
    className: 'whitespace-nowrap',
    sortKey: 'trade_date',
  },
  {
    header: 'Ticker',
    render: (trade) => <TickerLink ticker={trade.ticker} />,
    sortKey: 'ticker',
  },
  { header: 'Security', render: (trade) => trade.security_name, className: 'text-slate-600' },
  {
    header: 'Side',
    sortKey: 'side',
    render: (trade) => <Badge tone={SIDE_TONES[trade.side]}>{trade.side}</Badge>,
  },
  {
    header: 'Quantity',
    align: 'right',
    render: (trade) => formatQuantity(trade.quantity),
    sortKey: 'quantity',
  },
  {
    header: 'Price',
    align: 'right',
    render: (trade) => formatTradePrice(trade.price, trade.currency),
    sortKey: 'price',
  },
  {
    header: 'Fees',
    align: 'right',
    render: (trade) => formatCurrency(trade.fees, trade.currency),
    sortKey: 'fees',
  },
]

interface TradeTableProps {
  trades: Trade[]
  sort?: SortBy<TradeSortKey>
  onSort?: (sortKey: TradeSortKey) => void
}

function TradeTable({ trades, sort, onSort }: TradeTableProps) {
  const columns = [...COLUMNS]
  if (!onSort)
    columns.unshift({
      header: 'ID',
      render: (row) => {
        if (row.voided_at) return <Badge tone="neutral">{row.id} · Voided</Badge>
        return row.id
      },
    })
  return (
    <DataTable
      label="Trade records"
      columns={columns}
      rows={trades}
      getRowKey={(trade) => trade.id}
      sort={sort}
      onSort={onSort ? (sortKey) => onSort(sortKey as TradeSortKey) : undefined}
    />
  )
}

export default TradeTable
