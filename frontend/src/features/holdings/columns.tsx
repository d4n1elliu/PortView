import type { ReactNode } from 'react'

import type { Holding } from '../../api/types'
import type { HoldingSort } from '../savedViews/api'
import { LOCALE } from '../../config'
import { profitColour } from '../../lib/profit'
import {
  NO_VALUE,
  UNIT_PRICE_DECIMALS,
  formatCurrency,
  formatDate,
  formatPercent,
  formatQuantity,
} from '../../lib/format'
import type { Column } from '../../components/ui/DataTable'
import Profit from '../../components/Profit'
import TickerLink from '../../components/TickerLink'

export type HoldingColumn = Column<Holding> & { sortKey: HoldingSort }
type NumericKey = Exclude<HoldingSort, 'ticker' | 'sector'>

export const HOLDING_COLUMNS: HoldingColumn[] = [
  {
    header: 'Security',
    className: 'min-w-40',
    sortKey: 'ticker',
    render: (holding) => (
      <div className="wrap-anywhere">
        <div className="flex flex-wrap items-center gap-x-2 text-blue-800 [&_a]:font-semibold">
          <TickerLink ticker={holding.ticker} />
          {Number(holding.quantity) === 0 && (
            <span className="text-xs font-medium text-slate-600">
              {Number(holding.oversold_quantity) > 0 ? 'Oversold' : 'Closed'}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-xs text-slate-600">{holding.security_name}</div>
      </div>
    ),
    sortValue: (holding) => holding.ticker,
  },
  {
    header: 'Sector',
    className: 'min-w-32',
    sortKey: 'sector',
    render: (holding) => (
      <div className="wrap-anywhere">
        {holding.sector}
        <div className="mt-0.5 text-xs text-slate-600">{holding.asset_class}</div>
      </div>
    ),
    sortValue: (holding) => holding.sector,
  },
  numberColumn('Quantity', 'quantity', formatQuantity),
  moneyColumn('Avg cost', 'average_cost', formatUnitCost),
  {
    header: 'Last price',
    sortKey: 'last_price',
    align: 'right',
    sortValue: (holding) => (holding.last_price === null ? null : Number(holding.last_price)),
    render: renderLastPrice,
  },
  numberColumn('Day change', 'day_change', renderDayChange),
  moneyColumn('Market value', 'market_value'),
  numberColumn('Unrealised P&L', 'unrealised_pnl', (pnl, holding) => (
    <Profit amount={pnl} currency={holding.currency} returnOnCost={holding.unrealised_return} />
  )),
  numberColumn('Weight', 'weight', renderWeight),
  moneyColumn('Cost basis', 'cost_basis'),
  numberColumn('Realised P&L', 'realised_pnl', (pnl, holding) => (
    <Profit amount={pnl} currency={holding.currency} />
  )),
]

function renderLastPrice(holding: Holding) {
  if (holding.price_status === 'missing') {
    return <span className="font-medium text-red-700">Missing</span>
  }
  if (!holding.last_price || !holding.price_date) return NO_VALUE
  const stale = holding.price_status === 'stale'
  return (
    <div>
      {stale && <span className="mr-1 text-xs font-medium text-amber-800">Stale</span>}
      {formatCurrency(holding.last_price, holding.currency, UNIT_PRICE_DECIMALS)}
      <div className="mt-0.5 text-xs text-slate-600">{formatDate(holding.price_date)}</div>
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
      return value == null ? NO_VALUE : show(value, holding)
    },
    sortValue: (holding) => {
      const value = holding[sortKey]
      return value == null ? null : Number(value)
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

const changeFormat = new Intl.NumberFormat(LOCALE, {
  style: 'percent',
  signDisplay: 'exceptZero',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function renderDayChange(value: string, holding: Holding) {
  const { previous_price_date, price_date } = holding
  if (!previous_price_date || !price_date || holding.price_status !== 'current') return NO_VALUE
  const period = formatDate(previous_price_date) + ' to ' + formatDate(price_date)
  const amount = Number(value)
  const tone = amount > 0 ? 'bg-emerald-50' : amount < 0 ? 'bg-red-50' : 'bg-slate-100'
  return (
    <span
      title={period}
      className={
        'inline-block rounded-md px-2 py-1 text-xs font-semibold ' +
        tone +
        ' ' +
        profitColour(amount)
      }
    >
      {changeFormat.format(amount)}
      <span className="sr-only"> from {period}</span>
    </span>
  )
}

function renderWeight(weight: string) {
  const value = Number(weight)
  return (
    <div className="inline-flex min-w-16 flex-col gap-1.5">
      {formatPercent(value)}
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-blue-600" style={{ width: value * 100 + '%' }} />
      </div>
    </div>
  )
}

function formatUnitCost(value: string, currency: string): string {
  return formatCurrency(value, currency, UNIT_PRICE_DECIMALS, UNIT_PRICE_DECIMALS)
}
