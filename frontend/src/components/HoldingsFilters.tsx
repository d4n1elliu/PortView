import type { HoldingFilters as Filters } from '../lib/holdings'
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
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 pb-4 sm:px-6">
      <SearchInput
        label="Search by ticker or name"
        placeholder="Search ticker or name"
        value={filters.search}
        onChange={(search) => onFiltersChange({ ...filters, search })}
      />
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
  )
}

export default HoldingsFilters
