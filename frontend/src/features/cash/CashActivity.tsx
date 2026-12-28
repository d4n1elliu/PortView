import { useRef } from 'react'

import Button from '../../components/ui/Button'
import CardSort from '../../components/ui/CardSort'
import Pagination from '../../components/ui/Pagination'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { LAYOUTS } from '../../hooks/useTableLayout'
import { formatRange } from '../../lib/format'
import type { CashEntry, CashPage } from './api'
import CashRecords from './CashRecords'
import { CASH_COLUMNS } from './columns'
import type { Cash } from './useCash'

interface Props {
  cash: Cash
  page: CashPage
  onVoid?: (entry: CashEntry) => void
}

export default function CashActivity({ cash, page, onVoid }: Props) {
  const { filters, layout, setLayout, sort, sortBy, isRefreshing, setOffset } = cash
  const { items, total, offset, limit } = page
  const heading = useRef<HTMLHeadingElement>(null)
  const filtered = Object.values(filters).some(Boolean)
  function changePage(next: number) {
    setOffset(next)
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <section
      className="min-w-0 overflow-clip rounded-xl border border-slate-200 bg-white"
      aria-busy={isRefreshing}
    >
      <div className="space-y-3 px-3 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2 sm:gap-4">
          <div className="mr-auto flex flex-wrap items-center gap-x-2 gap-y-0.5 max-lg:flex-col max-lg:items-start">
            <h2
              ref={heading}
              tabIndex={-1}
              className="scroll-mt-5 text-base font-semibold sm:text-lg"
            >
              Cash activity
            </h2>
            <span aria-live="polite" className="text-xs tabular-nums text-slate-600">
              {isRefreshing
                ? 'Updating…'
                : items.length > 0 && formatRange(offset, items.length, total)}
            </span>
          </div>
          {total > 0 && (
            <ViewSwitch label="Cash layout" options={LAYOUTS} value={layout} onChange={setLayout} />
          )}
          {total > 0 && layout === 'Cards' && (
            <div className="text-sm text-slate-700 max-sm:w-full sm:[&_label]:flex-row sm:[&_label]:items-center sm:[&_label]:gap-2 sm:[&_label]:whitespace-nowrap">
              <CardSort columns={CASH_COLUMNS} sort={sort} onSort={sortBy} />
            </div>
          )}
        </div>
        {(filters.kind || filters.dateFrom) && (
          <p className="text-sm text-slate-600">
            Balances include all activity, even entries hidden by these filters.
          </p>
        )}
        {!filters.currency &&
          page.balances.length > 1 &&
          (sort.key === 'amount' || sort.key === 'balance') && (
            <p className="text-sm text-slate-600">
              Amounts sort by their recorded value without currency conversion.
            </p>
          )}
      </div>
      {total === 0 ? (
        <div className="border-t border-slate-200 px-4 py-8 text-center text-sm text-slate-600">
          <p>{filtered ? 'No entries match these filters.' : 'No cash activity yet.'}</p>
          {!filtered && (
            <p className="mt-1">
              {onVoid
                ? 'Start with your opening deposit, then record or import trades.'
                : 'Ask Operations to check the opening deposit.'}
            </p>
          )}
        </div>
      ) : (
        <div className={isRefreshing ? 'opacity-60' : undefined}>
          {items.length ? (
            <CashRecords cash={cash} items={items} onVoid={onVoid} />
          ) : (
            <div className="space-y-3 px-4 pb-5 text-sm sm:px-6">
              <p>This page no longer has any entries.</p>
              <Button variant="secondary" onClick={() => changePage(0)}>
                Show first page
              </Button>
            </div>
          )}
          <div inert={isRefreshing}>
            <Pagination total={total} offset={offset} pageSize={limit} onChange={changePage} />
          </div>
        </div>
      )}
    </section>
  )
}
