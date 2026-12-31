import { useState } from 'react'

import TickerLink from '../../components/TickerLink'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { formatCurrency, formatPercent } from '../../lib/format'
import { sumMoney } from '../../lib/holdings'
import type { ValuedHolding } from '../../lib/valuation'

const views = ['Assets', 'Positions'] as const
const colours = ['text-blue-600', 'text-indigo-500', 'text-amber-500', 'text-slate-400']
const panelColours = [...colours.slice(0, 3), 'text-cyan-600', 'text-slate-500']

interface Slice {
  name: string
  amount: number
  colour: string
  ticker?: string
}

type Position = Pick<ValuedHolding, 'ticker' | 'market_value'>

function positions(holdings: Position[], palette: string[]): Slice[] {
  const ranked = holdings.toSorted((a, b) => Number(b.market_value) - Number(a.market_value))
  const limit = ranked.length > palette.length ? palette.length - 1 : ranked.length
  const rows: Slice[] = ranked.slice(0, limit).map((holding, index) => ({
    name: holding.ticker,
    amount: Number(holding.market_value),
    colour: palette[index],
    ticker: holding.ticker,
  }))
  const other = ranked.slice(limit)
  if (other.length) {
    rows.push({
      name: 'Other (' + other.length + ')',
      amount: sumMoney(other.map((item) => item.market_value)),
      colour: palette[limit],
    })
  }
  return rows
}

interface Props {
  holdings: Position[]
  linkTickers?: boolean
  standalone?: boolean
  currency: string
  cash: number
  total: number
}

export default function PortfolioMix({
  holdings,
  currency,
  cash,
  total,
  linkTickers = true,
  standalone = false,
}: Props) {
  const [view, setView] = useState<(typeof views)[number]>('Assets')
  const compactRows = standalone && view === 'Positions'
  const invested = sumMoney(holdings.map((item) => item.market_value))
  const rows: Slice[] =
    view === 'Positions'
      ? positions(holdings, standalone ? panelColours : colours)
      : [{ name: 'Holdings', amount: invested, colour: colours[0] }]
  rows.push({ name: 'Cash', amount: cash, colour: 'text-teal-600' })

  return (
    <div className="@container/mix flex min-w-0 flex-col justify-center gap-3 px-[min(1rem,4vw)] py-4 sm:px-6 sm:py-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          className={
            standalone ? 'text-lg font-semibold' : 'text-sm font-semibold min-[23rem]:text-base'
          }
        >
          Portfolio mix
        </h2>
        <ViewSwitch
          label={currency + ' portfolio mix'}
          options={views}
          value={view}
          onChange={setView}
        />
      </div>
      <div
        className={
          'flex flex-wrap items-center justify-center gap-3 @min-[28rem]/mix:gap-7' +
          (standalone ? ' flex-1' : '')
        }
      >
        <div className="relative grid aspect-square w-20 max-w-full shrink-0 place-items-center @min-[18rem]/mix:w-24 @min-[28rem]/mix:w-32">
          <svg
            aria-hidden="true"
            viewBox="0 0 120 120"
            className="absolute inset-0 size-full -rotate-90"
            fill="none"
            stroke="currentColor"
            strokeWidth="13"
          >
            {rows.map((row, index) => {
              const before = rows.slice(0, index).reduce((sum, item) => sum + item.amount, 0)
              return (
                <circle
                  key={row.colour}
                  className={row.colour}
                  cx="60"
                  cy="60"
                  r="52"
                  pathLength="100"
                  strokeDasharray={(100 * row.amount) / total + ' 100'}
                  strokeDashoffset={(-100 * before) / total}
                />
              )
            })}
          </svg>
          <div className="text-center">
            <div className="text-sm font-semibold tracking-tight @min-[18rem]/mix:text-base @min-[28rem]/mix:text-xl">
              {formatPercent(invested / total)}
            </div>
            <div className="text-xs text-slate-600">Invested</div>
          </div>
        </div>
        <ul
          className="min-w-[min(10.25rem,100%)] flex-1 divide-y divide-slate-100 text-sm tabular-nums"
          aria-label={currency + ' share of portfolio value'}
        >
          {rows.map((row) => (
            <li
              key={row.colour}
              className={
                '@container/row grid grid-cols-[auto_1fr_auto] items-center gap-x-2 wrap-anywhere ' +
                (compactRows
                  ? 'py-0.5 @min-[23rem]/mix:grid-cols-[auto_1fr_auto_4rem]'
                  : 'py-2 @min-[28rem]/mix:grid-cols-[auto_1fr_auto_4rem]')
              }
            >
              <span
                aria-hidden="true"
                className={'size-2.5 rounded-full bg-current ' + row.colour}
              />
              <span className="font-medium">
                {linkTickers && row.ticker ? <TickerLink ticker={row.ticker} /> : row.name}
              </span>{' '}
              <span
                className={
                  'text-right text-[min(0.875rem,8.5cqi)] font-semibold tracking-tight ' +
                  (compactRows
                    ? '@max-[23rem]/mix:col-span-2 @max-[23rem]/mix:col-start-2 @max-[23rem]/mix:row-start-2 @max-[23rem]/mix:text-left'
                    : '@max-[28rem]/mix:col-span-2 @max-[28rem]/mix:col-start-2 @max-[28rem]/mix:row-start-2 @max-[28rem]/mix:text-left')
                }
              >
                {formatCurrency(row.amount, currency)}
              </span>{' '}
              <span className="text-right text-slate-600">{formatPercent(row.amount / total)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
