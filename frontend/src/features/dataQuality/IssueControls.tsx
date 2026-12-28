import { useRef } from 'react'

import Checkbox from '../../components/ui/Checkbox'
import Select from '../../components/ui/Select'
import { FOCUS_OUTLINE, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import SearchIcon from '../search/SearchIcon'
import { CLEAR_FILTERS } from './issues'
import { categories, type Category, type Filters } from './review'

interface Props {
  filters: Filters
  currencies: string[]
  counts: Record<Category, number>
  update: (changes: Partial<Filters>) => void
}

export default function IssueControls({ filters, currencies, counts, update }: Props) {
  const search = useRef<HTMLInputElement>(null)
  const { category, currency, priority, query, returnsOnly } = filters
  const active = category !== 'All' || currency || query || priority || returnsOnly
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <div
        role="group"
        aria-label="Filter issues"
        className="grid w-full grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 sm:flex sm:w-auto"
      >
        {categories.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={name === category}
            onClick={() => update({ category: name })}
            className={
              'flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-md px-1 text-xs font-medium text-slate-600 hover:text-slate-900 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm min-[26rem]:text-sm sm:min-h-8 sm:flex-row sm:gap-1.5 sm:px-3 ' +
              FOCUS_OUTLINE
            }
          >
            {name} <span className="text-xs tabular-nums">{counts[name]}</span>
          </button>
        ))}
      </div>
      <div className="relative min-w-0 grow basis-56">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-600">
          <SearchIcon />
        </span>
        <input
          ref={search}
          type="search"
          aria-label="Search issues"
          value={query}
          placeholder="Ticker, name or issue"
          title="Search by ticker, name, currency, trade number or issue"
          maxLength={120}
          className={TEXT_INPUT + ' pl-10 ' + FOCUS_OUTLINE}
          onChange={(event) => update({ query: event.target.value })}
        />
      </div>
      {currencies.length > 1 && (
        <Select
          label="Filter by currency"
          options={currencies}
          allLabel="All currencies"
          value={currency}
          onChange={(currency) => update({ currency })}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 max-sm:w-full">
        <Checkbox
          label="Blocks returns"
          title="Show issues that prevent calculating returns including cash"
          checked={!!returnsOnly}
          onChange={(returnsOnly) => update({ returnsOnly })}
        />
        {active && (
          <button
            type="button"
            className={TEXT_LINK + ' min-h-11 sm:min-h-10'}
            onClick={() => {
              update(CLEAR_FILTERS)
              search.current?.focus()
            }}
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  )
}
