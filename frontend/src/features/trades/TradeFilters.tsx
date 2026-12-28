import { useState } from 'react'
import type { TradeQuery } from '../../api/trades'
import type { TradeSide, TradeSortKey } from '../../api/types'
import Button from '../../components/ui/Button'
import DateRangeInputs from '../../components/ui/DateRangeInputs'
import Select from '../../components/ui/Select'
import { FOCUS_OUTLINE, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import {
  NO_TRADE_FILTERS,
  TRADE_COLUMNS,
  TRADE_SIDES,
  type TradeFilters as Filters,
} from '../../lib/trades'

interface Props {
  query: TradeQuery
  tickers?: string[]
  cards: boolean
  onFilter: (filters: Filters) => void
  onSort: (key: TradeSortKey) => void
}

export default function TradeFilters({ query, tickers, cards, onFilter, onSort }: Props) {
  const { filters, sort } = query
  const ascending = sort.direction === 'ascending'
  const count = Object.values(filters).filter(Boolean).length
  const [expanded, setExpanded] = useState(count > 0)
  return (
    <div className="px-3 text-sm sm:px-6">
      <button
        type="button"
        aria-controls="trade-filters"
        aria-expanded={expanded}
        className={
          'group flex min-h-11 w-full items-center gap-2 border-t border-slate-200 py-2 font-medium md:hidden ' +
          FOCUS_OUTLINE
        }
        onClick={() => setExpanded(!expanded)}
      >
        {cards ? 'Filters and sort' : 'Filters'}
        {count > 0 && (
          <span className="rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-800">
            {count} active
          </span>
        )}
        <svg
          aria-hidden="true"
          className="ml-auto size-4 group-aria-expanded:rotate-180"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path d="m3 6 5 5 5-5" />
        </svg>
      </button>
      <div
        id="trade-filters"
        className={'flex flex-wrap items-end gap-3 pb-4' + (expanded ? '' : ' max-md:hidden')}
      >
        <div
          className={
            'grid w-full min-w-0 grid-cols-2 gap-3 text-slate-700 max-[24rem]:grid-cols-1 lg:flex-1 ' +
            (tickers
              ? 'md:grid-cols-[1fr_0.8fr_1.1fr_1.1fr] lg:max-w-3xl'
              : 'md:grid-cols-3 lg:max-w-xl')
          }
        >
          {tickers && (
            <label className="flex min-w-0 flex-col gap-1">
              Ticker
              <Select
                label="Ticker"
                allLabel="All tickers"
                options={tickers}
                fullWidth
                keepSelection
                value={filters.ticker}
                onChange={(ticker) => onFilter({ ...filters, ticker })}
              />
            </label>
          )}
          <label className="flex min-w-0 flex-col gap-1">
            Side
            <Select
              label="Side"
              allLabel="All sides"
              options={TRADE_SIDES}
              fullWidth
              value={filters.side}
              onChange={(side) => onFilter({ ...filters, side: side as TradeSide | '' })}
            />
          </label>
          <DateRangeInputs
            stacked
            from={filters.dateFrom}
            to={filters.dateTo}
            onFromChange={(dateFrom) => onFilter({ ...filters, dateFrom })}
            onToChange={(dateTo) => onFilter({ ...filters, dateTo })}
          />
        </div>
        {cards && (
          <div className="flex min-w-0 items-end gap-2 max-sm:grow">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-slate-700">
              Sort by
              <select
                value={sort.key}
                className={TEXT_INPUT + ' sm:w-auto ' + FOCUS_OUTLINE}
                onChange={(event) => onSort(event.target.value as TradeSortKey)}
              >
                {Object.entries(TRADE_COLUMNS)
                  .filter(([key]) => tickers || key !== 'ticker')
                  .map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            <Button
              variant="secondary"
              aria-label={ascending ? 'Sort descending' : 'Sort ascending'}
              title={ascending ? 'Sort descending' : 'Sort ascending'}
              className="size-11 shrink-0 px-3 sm:size-10"
              onClick={() => onSort(sort.key)}
            >
              {ascending ? '↑' : '↓'}
            </Button>
          </div>
        )}
        {count > 0 && (
          <button
            className={TEXT_LINK + ' min-h-11 px-1 sm:min-h-10'}
            type="button"
            onClick={() => onFilter(NO_TRADE_FILTERS)}
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  )
}
