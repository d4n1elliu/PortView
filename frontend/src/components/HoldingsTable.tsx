import type { ReactNode } from 'react'

import type { Holding } from '../api/types'
import type { HoldingSort } from '../features/savedViews/api'
import { sortRows } from '../hooks/useSortedRows'
import type { SortBy } from '../lib/sorting'
import {
  NO_VALUE,
  UNIT_PRICE_DECIMALS,
  formatCurrency,
  formatDate,
  formatPercent,
  formatQuantity,
} from '../lib/format'
import DataTable from './ui/DataTable'
import type { Column } from './ui/DataTable'
import Profit from './Profit'
import TickerLink from './TickerLink'

type HoldingColumn = Column<Holding> & { sortKey: HoldingSort }
type NumericKey = Exclude<HoldingSort, 'ticker' | 'sector'>

const COLUMNS: HoldingColumn[] = [
  {
    header: 'Security',
    sortKey: 'ticker',
    render: (holding) => (
      <TwoLines main={<TickerLink ticker={holding.ticker} />} detail={holding.security_name} />
    ),
    sortValue: (holding) => holding.ticker,
  },
  {
    header: 'Sector',
    sortKey: 'sector',
    render: (holding) => <TwoLines main={holding.sector} detail={holding.asset_class} />,
    sortValue: (holding) => holding.sector,
  },
  numberColumn('Quantity', 'quantity', formatQuantity),
  moneyColumn('Avg cost', 'average_cost', formatUnitCost),
  {
    header: 'Last price',
    sortKey: 'last_price',
    align: 'right',
    sortValue: (holding) => (holding.last_price === null ? null : Number(holding.last_price)),
    render: (holding) => <LastPrice holding={holding} />,
  },
  moneyColumn('Cost basis', 'cost_basis'),
  moneyColumn('Market value', 'market_value'),
  numberColumn('Unrealised P&L', 'unrealised_pnl', (pnl, holding) => (
    <Profit amount={pnl} currency={holding.currency} returnOnCost={holding.unrealised_return} />
  )),
  numberColumn('Weight', 'weight', (weight) => formatPercent(Number(weight))),
  numberColumn('Realised P&L', 'realised_pnl', (pnl, holding) => (
    <Profit amount={pnl} currency={holding.currency} />
  )),
]

function LastPrice({ holding }: { holding: Holding }) {
  if (holding.price_status === 'missing') {
    return <span className="font-medium text-red-700">Missing</span>
  }
  if (!holding.last_price || !holding.price_date) return NO_VALUE
  const stale = holding.price_status === 'stale'
  return (
    <div className="whitespace-nowrap">
      {stale && <span className="mr-1 text-xs font-medium text-amber-800">Stale</span>}
      {formatCurrency(holding.last_price, holding.currency)}
      <div className="text-xs text-slate-500">{formatDate(holding.price_date)}</div>
    </div>
  )
}

function numberColumn(
  header: string,
  sortKey: NumericKey,
  show: (value: string, holding: Holding) => ReactNode,
): HoldingColumn {
  return {
    header,
    sortKey,
    align: 'right',
    render: (holding) => {
      const value = holding[sortKey]
      return value === null ? NO_VALUE : show(value, holding)
    },
    sortValue: (holding) => {
      const value = holding[sortKey]
      return value === null ? null : Number(value)
    },
  }
}

function moneyColumn(
  header: string,
  sortKey: NumericKey,
  format: (amount: string, currency: string) => string = formatCurrency,
): HoldingColumn {
  return numberColumn(header, sortKey, (amount, holding) => format(amount, holding.currency))
}

interface TwoLinesProps {
  main: ReactNode
  detail: string
}

function TwoLines({ main, detail }: TwoLinesProps) {
  return (
    <div className="min-w-32">
      <div>{main}</div>
      <div className="text-xs text-slate-500">{detail}</div>
    </div>
  )
}

/** Shows the same number of decimals on every row. */
function formatUnitCost(value: string, currency: string): string {
  return formatCurrency(value, currency, UNIT_PRICE_DECIMALS, UNIT_PRICE_DECIMALS)
}

interface Props {
  holdings: Holding[]
  sort: SortBy<HoldingSort> | null
  onSort: (key: HoldingSort) => void
}

function HoldingsTable({ holdings, sort, onSort }: Props) {
  return (
    <DataTable
      label="Portfolio positions"
      columns={COLUMNS}
      rows={sortRows(holdings, COLUMNS, sort)}
      sort={sort}
      onSort={(key) => onSort(key as HoldingSort)}
      getRowKey={(holding) => holding.ticker}
    />
  )
}

export default HoldingsTable
