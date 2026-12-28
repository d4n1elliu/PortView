import TickerLink from '../../components/TickerLink'
import DataTable, { type Column } from '../../components/ui/DataTable'
import { formatDate } from '../../lib/format'
import { FOCUS_OUTLINE } from '../../lib/styles'
import type { Payment, PaymentSort } from './api'
import { netCash, PAYMENT_COLUMNS } from './payments'
import type { Income } from './useIncome'

interface Props {
  items: Payment[]
  income: Income
  names: Map<string, string>
  onVoid?: (payment: Payment) => void
}

function PaymentType({ kind }: Pick<Payment, 'kind'>) {
  const tone = kind === 'dividend' ? 'bg-blue-50 text-blue-800' : 'bg-teal-50 text-teal-800'
  return (
    <span className={'rounded-md px-2 py-1 text-xs font-semibold capitalize ' + tone}>{kind}</span>
  )
}

function Source({ payment }: { payment: Payment }) {
  return (
    <div className="text-xs text-slate-600">
      {payment.import_batch_id
        ? 'Import #' + payment.import_batch_id + ' · Row ' + payment.import_row
        : 'Manual entry'}
    </div>
  )
}

export default function PaymentRecords({ items, names, onVoid, income }: Props) {
  const { isRefreshing, layout, sort, sortBy } = income
  function action(payment: Payment) {
    return (
      onVoid && (
        <button
          type="button"
          className={
            'min-h-11 rounded-md px-3 font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 sm:min-h-9 ' +
            FOCUS_OUTLINE
          }
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            onVoid(payment)
          }}
          disabled={isRefreshing}
          aria-haspopup="dialog"
          aria-label={'Void ' + payment.ticker + ' payment ' + payment.id}
        >
          Void
        </button>
      )
    )
  }

  if (layout === 'Cards')
    return (
      <ul
        aria-label="Income payments"
        className="grid gap-3 border-t border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2 sm:px-6 sm:py-4 lg:grid-cols-3"
      >
        {items.map((p) => (
          <li
            key={p.id}
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm tabular-nums wrap-anywhere shadow-xs"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-base text-blue-800 [&_a]:font-semibold">
                  <TickerLink ticker={p.ticker} />
                </span>
                <PaymentType kind={p.kind} />
              </div>
              <p className="mt-1 text-xs text-slate-600">{names.get(p.ticker)}</p>
            </div>
            <div className="mt-auto">
              <p className="text-lg font-semibold tracking-tight">{netCash(p)}</p>
              <p className="mt-0.5 text-xs text-slate-600">
                Paid <time dateTime={p.paid_on}>{formatDate(p.paid_on)}</time> · #{p.id}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
              <div className="min-w-0">
                <p>
                  <span className="sr-only">Recorded by </span>
                  {p.recorded_by}
                </p>
                <Source payment={p} />
              </div>
              {action(p)}
            </div>
          </li>
        ))}
      </ul>
    )

  const columns: Column<Payment>[] = [
    {
      header: PAYMENT_COLUMNS.paid_on,
      sortKey: 'paid_on',
      className: 'whitespace-nowrap',
      render: (p) => (
        <>
          <time dateTime={p.paid_on}>{formatDate(p.paid_on)}</time>
          <p className="mt-0.5 text-xs text-slate-600">#{p.id}</p>
        </>
      ),
    },
    {
      header: PAYMENT_COLUMNS.ticker,
      sortKey: 'ticker',
      className: 'min-w-36 max-w-60 wrap-anywhere',
      render: (p) => (
        <>
          <span className="text-blue-800 [&_a]:font-semibold">
            <TickerLink ticker={p.ticker} />
          </span>
          <p className="mt-0.5 text-xs text-slate-600">{names.get(p.ticker)}</p>
        </>
      ),
    },
    { header: PAYMENT_COLUMNS.kind, sortKey: 'kind', render: (p) => <PaymentType kind={p.kind} /> },
    {
      header: 'Recorded by',
      className: 'min-w-36 max-w-60 wrap-anywhere',
      render: (p) => (
        <>
          {p.recorded_by}
          <Source payment={p} />
        </>
      ),
    },
    {
      header: PAYMENT_COLUMNS.amount,
      sortKey: 'amount',
      align: 'right',
      className: 'font-semibold',
      render: netCash,
    },
  ]
  if (onVoid) columns.push({ header: 'Action', className: 'w-24', render: action })
  return (
    <DataTable
      label="Income payments"
      compactHeaders
      columns={columns}
      rows={items}
      getRowKey={(p) => p.id}
      sort={sort}
      onSort={(key) => sortBy(key as PaymentSort)}
    />
  )
}
