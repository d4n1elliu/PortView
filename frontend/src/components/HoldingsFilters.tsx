import { useId, useState } from 'react'

import type { HoldingFilters as Filters } from '../lib/holdings'
import Button from './ui/Button'
import Checkbox from './ui/Checkbox'
import DateInput from './ui/DateInput'
import SearchInput from './ui/SearchInput'
import Select from './ui/Select'

interface HoldingsFiltersProps {
  filters: Filters
  sectors: string[]
  assetClasses: string[]
  showClosed: boolean
  closedCount: number
  asOf: string
  today: string
  onAsOfChange: (asOf: string) => void
  onFiltersChange: (filters: Filters) => void
  onShowClosedChange: (showClosed: boolean) => void
}

function HoldingsFilters({
  filters,
  sectors,
  assetClasses,
  showClosed,
  closedCount,
  asOf,
  today,
  onAsOfChange,
  onFiltersChange,
  onShowClosedChange,
}: HoldingsFiltersProps) {
  const id = useId()
  const active = [filters.sector, filters.assetClass, asOf, showClosed].filter(Boolean).length
  const [expanded, setExpanded] = useState(active > 0)
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 pb-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-2 w-full xl:min-w-48 xl:flex-1 [&_input]:w-full">
        <SearchInput
          label="Search by ticker or name"
          placeholder="Ticker or name"
          value={filters.search}
          onChange={(search) => onFiltersChange({ ...filters, search })}
        />
        <Button
          variant="secondary"
          className="shrink-0 px-3 xl:hidden"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          Filters{active > 0 && ' (' + active + ')'}
        </Button>
      </div>
      <div
        id={id}
        className={`min-w-0 max-w-full flex-wrap items-center gap-2 xl:flex xl:[&_select]:max-w-52 ${expanded ? 'flex' : 'hidden'}`}
      >
        <Select
          label="Sector"
          allLabel="All sectors"
          options={sectors}
          keepSelection
          value={filters.sector}
          onChange={(sector) => onFiltersChange({ ...filters, sector })}
        />
        <Select
          label="Asset class"
          allLabel="All asset classes"
          options={assetClasses}
          keepSelection
          value={filters.assetClass}
          onChange={(assetClass) => onFiltersChange({ ...filters, assetClass })}
        />
        <Checkbox
          label={`Show closed positions (${closedCount})`}
          checked={showClosed}
          onChange={onShowClosedChange}
          disabled={!showClosed && closedCount === 0}
          title={!showClosed && closedCount === 0 ? 'No closed positions yet' : undefined}
        />
        <DateInput label="As at" value={asOf} max={today} onChange={onAsOfChange} />
      </div>
    </div>
  )
}

export default HoldingsFilters
