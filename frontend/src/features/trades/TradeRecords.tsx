import type { Trade, TradeRecord, TradeSortKey } from '../../api/types'
import TickerLink from '../../components/TickerLink'
import Badge from '../../components/ui/Badge'
import DataTable, { type Column } from '../../components/ui/DataTable'
import { formatCurrency, formatDate, formatQuantity, NO_VALUE } from '../../lib/format'
import type { SortBy } from '../../lib/sorting'
import { FOCUS_OUTLINE } from '../../lib/styles'
import { formatTradePrice, TRADE_COLUMNS } from '../../lib/trades'

export interface TradeActions {
  disabled: boolean
  correct: (trade: Trade) => void
  void: (trade: Trade) => void
}

interface Props {
  trades: TradeRecord[]
  singleSecurity?: boolean
  reviewId?: number
  actions?: TradeActions
  cards: boolean
  sort: SortBy<TradeSortKey>
  onSort: (key: TradeSortKey) => void
}

function Side({ side }: Pick<Trade, 'side'>) {
  const tone = side === 'BUY' ? 'bg-blue-50 text-blue-800' : 'bg-teal-50 text-teal-800'
  return (
    <span className={'inline-block w-13 rounded-md py-1 text-center text-xs font-semibold ' + tone}>
      {side}
    </span>
  )
}

function Reference({ trade, reviewId }: { trade: Trade; reviewId?: number }) {
  if (trade.id === reviewId) return <Badge tone="warning">Review #{trade.id}</Badge>
  return <span className="text-xs text-slate-600">#{trade.id}</span>
}

function RowActions({ trade, actions }: { trade: Trade; actions: TradeActions }) {
  const label = trade.ticker + ' trade ' + trade.id
  const button = 'min-h-11 flex-1 rounded-md px-2 text-sm font-medium sm:min-h-9 ' + FOCUS_OUTLINE
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className={button + ' text-slate-800 hover:bg-slate-100'}
        disabled={actions.disabled}
        aria-label={'Correct ' + label}
        onClick={() => actions.correct(trade)}
      >
        Correct
      </button>
      <button
        type="button"
        className={button + ' text-red-700 hover:bg-red-50'}
        disabled={actions.disabled}
        aria-label={'Void ' + label}
        onClick={() => actions.void(trade)}
      >
        Void
      </button>
    </div>
  )
}

const amounts = {
  quantity: (row: TradeRecord) => formatQuantity(row.quantity),
  price: (row: TradeRecord) => formatTradePrice(row.price, row.currency),
  gross: (row: TradeRecord) =>
    row.gross == null ? NO_VALUE : formatCurrency(row.gross, row.currency),
  fees: (row: TradeRecord) => formatCurrency(row.fees, row.currency),
}

const metrics = ['quantity', 'price', 'gross', 'fees'] as const

function Cards({ trades, actions, reviewId, singleSecurity }: Props) {
  return (
    <ul
      aria-label="Trade records"
      className="grid gap-3 border-t border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2 sm:px-6 sm:py-4 lg:grid-cols-3"
    >
      {trades.map((row) => (
        <li
          key={row.id}
          className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-4 text-sm tabular-nums wrap-anywhere shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-base font-semibold text-blue-800">
              {!singleSecurity && <TickerLink ticker={row.ticker} />}
              <Side side={row.side} />
            </div>
            <time dateTime={row.trade_date}>{formatDate(row.trade_date)}</time>
          </div>
          <div className="mt-1 flex items-start justify-between gap-2 text-xs text-slate-600">
            <p>
              {!singleSecurity && (
                <>
                  <span>{row.security_name}</span> ·{' '}
                </>
              )}
              {row.currency}
            </p>
            <span className="shrink-0">
              <Reference trade={row} reviewId={reviewId} />
            </span>
          </div>
          <dl className="mt-auto grid gap-1.5 pt-4">
            {metrics.map((key) => (
              <div key={key} className="flex flex-wrap items-baseline gap-x-2">
                <dt className="text-slate-600">{TRADE_COLUMNS[key]}</dt>
                <dd className={'ml-auto text-right' + (key === 'gross' ? ' font-semibold' : '')}>
                  {amounts[key](row)}
                </dd>
              </div>
            ))}
          </dl>
          {actions && (
            <div className="mt-3 -mb-2 border-t border-slate-100 pt-1">
              <RowActions trade={row} actions={actions} />
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

export default function TradeRecords(props: Props) {
  const { trades, actions, reviewId, sort, onSort, cards, singleSecurity } = props
  if (cards) return <Cards {...props} />

  const columns: Column<TradeRecord>[] = [
    {
      header: TRADE_COLUMNS.trade_date,
      sortKey: 'trade_date',
      className: 'whitespace-nowrap',
      render: (row) => (
        <>
          <time dateTime={row.trade_date}>{formatDate(row.trade_date)}</time>
          <div className="mt-0.5">
            <Reference trade={row} reviewId={reviewId} />
          </div>
        </>
      ),
    },
    {
      header: TRADE_COLUMNS.ticker,
      sortKey: 'ticker',
      className: 'min-w-36 max-w-60 wrap-anywhere',
      render: (row) => (
        <>
          <span className="text-blue-800 [&_a]:font-semibold">
            <TickerLink ticker={row.ticker} />
          </span>
          <p className="mt-0.5 text-xs text-slate-600">
            <span>{row.security_name}</span> · {row.currency}
          </p>
        </>
      ),
    },
    {
      header: TRADE_COLUMNS.side,
      sortKey: 'side',
      render: (row) => <Side side={row.side} />,
    },
    ...metrics.map((key) => ({
      header: TRADE_COLUMNS[key],
      sortKey: key,
      align: 'right' as const,
      className: key === 'gross' ? 'font-semibold' : '',
      render: amounts[key],
    })),
  ]
  if (actions)
    columns.push({
      header: 'Actions',
      className: 'w-32',
      render: (row) => <RowActions trade={row} actions={actions} />,
    })
  return (
    <DataTable
      label="Trade records"
      compactHeaders
      columns={singleSecurity ? columns.filter((column) => column.sortKey !== 'ticker') : columns}
      rows={trades}
      getRowKey={(row) => row.id}
      sort={sort}
      onSort={(key) => onSort(key as TradeSortKey)}
    />
  )
}
