import Card from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import type { Column } from '../../components/ui/DataTable'
import Pagination from '../../components/ui/Pagination'
import StatTiles from '../../components/ui/StatTiles'
import TickerLink from '../../components/TickerLink'
import { formatCount, formatCurrency, formatDate } from '../../lib/format'
import { TEXT_LINK } from '../../lib/styles'
import type { IncomePage, Payment } from './api'

interface Props {
  page: IncomePage
  onPageChange: (offset: number) => void
  onVoid?: (payment: Payment) => void
}

const COLUMNS: Column<Payment>[] = [
  { header: 'Ticker', render: (p) => <TickerLink ticker={p.ticker} /> },
  { header: 'Paid on', className: 'whitespace-nowrap', render: (p) => formatDate(p.paid_on) },
  { header: 'Type', className: 'capitalize', render: (p) => p.kind },
  {
    header: 'Recorded by',
    render: (p) => (
      <>
        {p.recorded_by}
        {p.import_batch_id && (
          <span className="block text-xs text-slate-600">
            Import #{p.import_batch_id} · Row {p.import_row}
          </span>
        )}
      </>
    ),
  },
  {
    header: 'Net cash',
    align: 'right',
    render: (p) => p.currency + ' ' + formatCurrency(p.amount, p.currency),
  },
]

export default function PaymentHistory({ page, onPageChange, onVoid }: Props) {
  const columns = [...COLUMNS]
  if (onVoid)
    columns.push({
      header: 'Action',
      render: (p) => (
        <button
          type="button"
          className={TEXT_LINK}
          aria-label={'Void ' + p.ticker + ' payment ' + p.id}
          onClick={() => onVoid(p)}
        >
          Void
        </button>
      ),
    })

  return (
    <>
      {page.totals.map((t) => (
        <StatTiles
          key={t.currency}
          stats={[
            {
              label: 'Dividends (' + t.currency + ')',
              value: formatCurrency(t.dividends, t.currency),
            },
            {
              label: 'Distributions (' + t.currency + ')',
              value: formatCurrency(t.distributions, t.currency),
            },
            {
              label: 'Total income (' + t.currency + ')',
              value: formatCurrency(t.total, t.currency),
            },
          ]}
        />
      ))}
      <Card
        title="Payment history"
        aside={formatCount(page.total, 'payment', 'payments')}
        padded={false}
      >
        <DataTable
          label="Income payments"
          columns={columns}
          rows={page.items}
          getRowKey={(p) => p.id}
        />
        <Pagination
          total={page.total}
          offset={page.offset}
          pageSize={page.limit}
          onChange={onPageChange}
        />
      </Card>
    </>
  )
}
