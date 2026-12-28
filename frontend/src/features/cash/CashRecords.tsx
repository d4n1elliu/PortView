import TickerLink from '../../components/TickerLink'
import DataTable, { type Column } from '../../components/ui/DataTable'
import { formatCurrency, formatDate, formatProfit } from '../../lib/format'
import { profitColour } from '../../lib/profit'
import { FOCUS_OUTLINE } from '../../lib/styles'
import type { CashEntry, CashSort } from './api'
import { CASH_COLUMNS } from './columns'
import type { Cash } from './useCash'

interface Props {
  items: CashEntry[]
  cash: Cash
  onVoid?: (entry: CashEntry) => void
}

const tones = {
  deposit: 'bg-blue-50 text-blue-800',
  withdrawal: 'bg-amber-50 text-amber-800',
  buy: 'bg-violet-50 text-violet-800',
  sell: 'bg-violet-50 text-violet-800',
  dividend: 'bg-teal-50 text-teal-800',
  distribution: 'bg-teal-50 text-teal-800',
}

function isTransfer(entry: CashEntry) {
  return entry.kind === 'deposit' || entry.kind === 'withdrawal'
}

function entryKey(entry: CashEntry) {
  return entry.kind + entry.id
}

function entryType({ kind }: CashEntry) {
  return (
    <span className={'rounded-md px-2 py-1 text-xs font-semibold capitalize ' + tones[kind]}>
      {kind}
    </span>
  )
}

function reference(entry: CashEntry) {
  const batch = entry.import_batch_id
  if (isTransfer(entry))
    return (
      <>
        <p className="font-medium">{entry.reference || 'Transfer #' + entry.id}</p>
        <p className="mt-0.5 text-xs text-slate-600">
          {entry.recorded_by}
          {batch && ' · Import #' + batch}
        </p>
      </>
    )
  return (
    <>
      <span className="text-blue-800 [&_a]:font-semibold">
        <TickerLink ticker={entry.reference} />
      </span>
      {batch && <p className="mt-0.5 text-xs text-slate-600">Income import #{batch}</p>}
    </>
  )
}

function amount({ amount, currency }: CashEntry) {
  const signed = formatProfit(amount, currency)
  return (
    <span className="font-semibold tabular-nums">
      {!signed.includes(currency) && (
        <span className="text-xs font-medium text-slate-600">{currency} </span>
      )}
      <span className={profitColour(amount)}>{signed}</span>
    </span>
  )
}

function balance({ balance, currency }: CashEntry) {
  return formatCurrency(balance, currency)
}

export default function CashRecords({ cash, items, onVoid }: Props) {
  const { sort, sortBy, layout, isRefreshing } = cash

  function action(entry: CashEntry) {
    return (
      onVoid &&
      isTransfer(entry) && (
        <button
          type="button"
          className={
            'min-h-11 rounded-md px-3 font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 sm:min-h-9 ' +
            FOCUS_OUTLINE
          }
          aria-haspopup="dialog"
          aria-label={'Void ' + entry.kind + ' ' + entry.id}
          disabled={isRefreshing}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            onVoid(entry)
          }}
        >
          Void
        </button>
      )
    )
  }

  if (layout === 'Cards')
    return (
      <ul
        aria-label="Cash transactions"
        className="grid gap-3 border-t border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2 sm:px-6 sm:py-4 lg:grid-cols-3"
      >
        {items.map((entry) => (
          <li
            key={entryKey(entry)}
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm tabular-nums wrap-anywhere shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              {entryType(entry)}
              <time className="text-xs text-slate-600" dateTime={entry.effective_date}>
                {formatDate(entry.effective_date)}
              </time>
            </div>
            <div className="flex grow items-start justify-between gap-2">
              <div className="min-w-0">{reference(entry)}</div>
              {action(entry)}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-100 pt-3">
              {amount(entry)}
              <span className="text-xs text-slate-600">Balance {balance(entry)}</span>
            </div>
          </li>
        ))}
      </ul>
    )

  const columns: Column<CashEntry>[] = [
    {
      header: CASH_COLUMNS.effective_date,
      sortKey: 'effective_date',
      className: 'whitespace-nowrap',
      render: (e) => <time dateTime={e.effective_date}>{formatDate(e.effective_date)}</time>,
    },
    { header: CASH_COLUMNS.kind, sortKey: 'kind', render: entryType },
    {
      header: CASH_COLUMNS.reference,
      sortKey: 'reference',
      className: 'min-w-36 max-w-64 wrap-anywhere',
      render: reference,
    },
    { header: CASH_COLUMNS.amount, sortKey: 'amount', align: 'right', render: amount },
    { header: CASH_COLUMNS.balance, sortKey: 'balance', align: 'right', render: balance },
  ]
  if (onVoid) columns.push({ header: 'Action', className: 'w-24', render: action })

  return (
    <DataTable
      label="Cash transactions"
      compactHeaders
      columns={columns}
      rows={items}
      getRowKey={entryKey}
      sort={sort}
      onSort={(key) => sortBy(key as CashSort)}
    />
  )
}
