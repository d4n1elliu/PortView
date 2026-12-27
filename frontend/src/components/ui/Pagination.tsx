import Button from './Button'

interface PaginationProps {
  /** Number of rows skipped before the current page. */
  offset: number
  pageSize: number
  total: number
  onChange: (offset: number) => void
}

function Pagination({ offset, pageSize, total, onChange }: PaginationProps) {
  if (total <= pageSize) return null

  return (
    <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-3">
      <Button
        variant="secondary"
        disabled={offset === 0}
        onClick={() => onChange(Math.max(0, offset - pageSize))}
      >
        Previous
      </Button>
      <Button
        variant="secondary"
        disabled={offset + pageSize >= total}
        onClick={() => onChange(offset + pageSize)}
      >
        Next
      </Button>
    </div>
  )
}

export default Pagination
