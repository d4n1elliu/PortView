import { useRef, useState } from 'react'

import Button from '../../components/ui/Button'
import CardSort from '../../components/ui/CardSort'
import DateRangeInputs from '../../components/ui/DateRangeInputs'
import Select from '../../components/ui/Select'
import { formatDate } from '../../lib/format'
import { TEXT_INPUT } from '../../lib/styles'
import SearchIcon from '../search/SearchIcon'
import { COLUMNS } from './library'
import type { Library } from './useLibrary'

export default function LibraryControls({ library }: { library: Library }) {
  const {
    view,
    page,
    term,
    setTerm,
    update,
    sort,
    sortBy,
    layout,
    filtered,
    clearFilters,
    invalidRange,
  } = library
  const [expanded, setExpanded] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const cards = layout === 'Cards'
  const summary = [
    view.ticker,
    view.date_from && 'From ' + formatDate(view.date_from),
    view.date_to && 'To ' + formatDate(view.date_to),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="space-y-3 text-sm text-slate-700">
      <div className="flex flex-wrap items-end gap-3 lg:flex-nowrap">
        <form
          role="search"
          className="min-w-0 flex-1 basis-52"
          onSubmit={(event) => {
            event.preventDefault()
            update({})
          }}
        >
          <label className="flex flex-col gap-1">
            Search research
            <span className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-600">
                <SearchIcon />
              </span>
              <input
                type="search"
                className={TEXT_INPUT + ' pl-10'}
                maxLength={200}
                ref={input}
                placeholder="Title, ticker, file or text"
                value={term}
                onChange={(e) => setTerm(e.target.value.replaceAll('\0', ''))}
              />
            </span>
          </label>
        </form>
        <button
          type="button"
          aria-expanded={expanded || invalidRange}
          aria-controls="library-filters"
          className="group flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-slate-300 px-3 py-2 text-left font-medium sm:hidden"
          onClick={() => setExpanded(!expanded)}
          disabled={invalidRange}
        >
          {cards ? 'Filters and sort' : 'Filters'}
          <span className="ml-auto text-right text-xs text-slate-600">{summary}</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className="size-4 shrink-0 group-aria-expanded:rotate-180"
          >
            <path d="m3 6 5 5 5-5" />
          </svg>
        </button>
        <div
          id="library-filters"
          className={
            'grid w-full grid-cols-1 items-end gap-3 min-[26rem]:grid-cols-2 sm:max-lg:order-last sm:grid-cols-3 lg:w-auto lg:grid-cols-[9rem_10rem_10rem] ' +
            (!expanded && !invalidRange ? 'max-sm:hidden' : '')
          }
        >
          <label className="flex min-w-0 flex-col gap-1 max-sm:col-span-full">
            Ticker
            <Select
              label="Ticker"
              allLabel="All tickers"
              value={view.ticker}
              options={page?.tickers ?? []}
              keepSelection
              fullWidth
              onChange={(ticker) => update({ ticker })}
            />
          </label>
          <DateRangeInputs
            stacked
            from={view.date_from}
            to={view.date_to}
            onFromChange={(date_from) => update({ date_from })}
            onToChange={(date_to) => update({ date_to })}
          />
          {cards && (
            <div className="col-span-full sm:hidden">
              <CardSort columns={COLUMNS} sort={sort} onSort={sortBy} />
            </div>
          )}
        </div>
        {filtered && (
          <Button
            variant="secondary"
            className="shrink-0 max-sm:w-full"
            onClick={() => {
              clearFilters()
              input.current?.focus()
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      {invalidRange && (
        <p role="alert" className="text-red-800">
          Choose a start date on or before the end date.
        </p>
      )}
    </div>
  )
}
