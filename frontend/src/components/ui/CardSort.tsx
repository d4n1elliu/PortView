import type { SortBy, SortDirection } from '../../lib/sorting'
import { FOCUS_OUTLINE, TEXT_INPUT } from '../../lib/styles'
import ActionIcon from './ActionIcon'
import Button from './Button'

export function SortDirectionButton({
  direction,
  onClick,
}: {
  direction: SortDirection
  onClick: () => void
}) {
  const ascending = direction === 'ascending'
  const label = ascending ? 'Sort descending' : 'Sort ascending'
  return (
    <Button variant="secondary" iconOnly aria-label={label} title={label} onClick={onClick}>
      <ActionIcon name={ascending ? 'up' : 'down'} />
    </Button>
  )
}

interface Props<Key extends string> {
  sort: SortBy<Key>
  columns: Record<Key, string>
  onSort: (key: Key) => void
}

export default function CardSort<Key extends string>({ sort, columns, onSort }: Props<Key>) {
  return (
    <div className="flex min-w-0 items-end gap-2 max-lg:col-span-2 sm:ml-auto">
      <label className="flex min-w-0 flex-1 flex-col gap-1">
        Sort by
        <select
          className={TEXT_INPUT + ' sm:w-auto ' + FOCUS_OUTLINE}
          value={sort.key}
          onChange={(event) => onSort(event.target.value as Key)}
        >
          {Object.keys(columns).map((key) => (
            <option key={key} value={key}>
              {columns[key as Key]}
            </option>
          ))}
        </select>
      </label>
      <SortDirectionButton direction={sort.direction} onClick={() => onSort(sort.key)} />
    </div>
  )
}
