import { useRef, useState } from 'react'

import type { CatalogueEntry } from '../../api/securities'
import CardSort from '../../components/ui/CardSort'
import Select from '../../components/ui/Select'
import { FOCUS_OUTLINE, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import SearchIcon from '../search/SearchIcon'
import {
  CLEAR_FILTERS,
  COLUMNS,
  VIEWS,
  type CatalogueSort,
  type CatalogueStatus,
  type CatalogueView,
} from './catalogue'

interface Props {
  entries: CatalogueEntry[]
  reviewCount: number
  view: CatalogueView
  cards: boolean
  update: (changes: Partial<CatalogueView>) => void
  onSort: (key: CatalogueSort) => void
}

const fields = { sector: 'Sector', asset_class: 'Asset class' }

export default function CatalogueControls({
  entries,
  reviewCount,
  view,
  cards,
  update,
  onSort,
}: Props) {
  const [expanded, setExpanded] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const summary = [view.status !== 'active' && VIEWS[view.status], view.sector, view.asset_class]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="flex flex-wrap items-end gap-3 text-sm text-slate-700 xl:flex-nowrap">
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 sm:justify-start">
          <label htmlFor="catalogue-search">Search securities</label>
          {(view.q || summary) && (
            <button
              type="button"
              className={TEXT_LINK + ' -my-1 py-1 text-xs'}
              onClick={() => {
                update(CLEAR_FILTERS)
                input.current?.focus()
              }}
            >
              Clear filters
            </button>
          )}
        </div>
        <span className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-600">
            <SearchIcon />
          </span>
          <input
            ref={input}
            id="catalogue-search"
            type="search"
            value={view.q}
            onChange={(event) => update({ q: event.target.value.replaceAll('\0', '') })}
            placeholder="Ticker, name or sector"
            maxLength={200}
            className={TEXT_INPUT + ' pl-10 ' + FOCUS_OUTLINE}
          />
        </span>
      </div>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="catalogue-filters"
        onClick={() => setExpanded(!expanded)}
        className="group flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-slate-300 px-3 py-2 text-left font-medium sm:hidden"
      >
        <span className="shrink-0">{cards ? 'Filters and sort' : 'Filters'}</span>
        <span className="ml-auto line-clamp-2 min-w-0 text-right text-xs wrap-anywhere text-slate-600 group-aria-expanded:hidden">
          {summary}
        </span>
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
        id="catalogue-filters"
        className={'w-full max-sm:space-y-3 sm:contents ' + (!expanded ? 'max-sm:hidden' : '')}
      >
        <div className="grid w-full min-w-0 grid-cols-1 items-end gap-3 min-[26rem]:grid-cols-2 sm:grid-cols-[minmax(14.5rem,1.35fr)_1fr_1fr] sm:max-xl:order-last xl:w-auto xl:flex-[2]">
          <label className="flex min-w-0 flex-col gap-1 max-sm:col-span-full">
            View
            <select
              className={TEXT_INPUT + ' ' + FOCUS_OUTLINE}
              value={view.status}
              onChange={(event) => update({ status: event.target.value as CatalogueStatus })}
            >
              {Object.entries(VIEWS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                  {key === 'review' && ' (' + reviewCount + ')'}
                </option>
              ))}
            </select>
          </label>
          {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => (
            <label key={key} className="flex min-w-0 flex-col gap-1">
              {fields[key]}
              <Select
                label={fields[key]}
                value={view[key]}
                allLabel={key === 'sector' ? 'All sectors' : 'All classes'}
                options={[...new Set(entries.map((entry) => entry[key]))].sort()}
                keepSelection
                fullWidth
                onChange={(value) => update({ [key]: value })}
              />
            </label>
          ))}
        </div>
        {cards && <CardSort columns={COLUMNS} sort={view.sort} onSort={onSort} />}
      </div>
    </div>
  )
}
