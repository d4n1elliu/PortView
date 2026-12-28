import { useRef, useState } from 'react'

import type { Security } from '../../api/types'
import ActionIcon from '../../components/ui/ActionIcon'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import SummaryLoading from '../../components/ui/SummaryLoading'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { LAYOUTS } from '../../hooks/useTableLayout'
import { formatRange } from '../../lib/format'
import { FOCUS_OUTLINE } from '../../lib/styles'
import type { Payment } from './api'
import IncomeFilters from './IncomeFilters'
import PaymentRecords from './PaymentRecords'
import PaymentSummary from './PaymentSummary'
import { PAYMENT_COLUMNS } from './payments'
import type { Income } from './useIncome'

interface Props {
  income: Income
  securities: Security[]
  onVoid?: (payment: Payment) => void
}

export default function PaymentHistory({ income, securities, onVoid }: Props) {
  const { page, layout, setLayout, filters, setOffset, reload, error, isRefreshing } = income
  const heading = useRef<HTMLHeadingElement>(null)
  const [expanded, setExpanded] = useState(false)
  const filtered = Object.values(filters).filter(Boolean).join(' · ')
  const { key, direction } = income.sort

  function changePage(offset: number) {
    setOffset(offset)
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <>
      {!page && !error && <SummaryLoading section="income" />}
      {page && <PaymentSummary page={page} busy={isRefreshing} />}
      <section
        className="min-w-0 overflow-clip rounded-xl border border-slate-200 bg-white"
        aria-busy={isRefreshing}
      >
        <div className="space-y-3 px-3 pt-4 sm:px-6 md:space-y-4 md:pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 max-sm:flex-col max-sm:items-start">
              <h2
                ref={heading}
                tabIndex={-1}
                className="scroll-mt-5 text-base font-semibold sm:text-lg"
              >
                Payment history
              </h2>
              <span aria-live="polite" className="text-xs tabular-nums text-slate-600">
                {isRefreshing
                  ? 'Updating…'
                  : page &&
                    page.items.length > 0 &&
                    formatRange(page.offset, page.items.length, page.total)}
              </span>
            </div>
            <ViewSwitch
              label="Payment layout"
              options={LAYOUTS}
              value={layout}
              onChange={setLayout}
            />
          </div>
          <button
            type="button"
            aria-controls="payment-filters"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className={
              'group flex min-h-11 w-full items-center gap-2 border-t border-slate-200 py-2 text-left text-sm font-medium md:hidden ' +
              FOCUS_OUTLINE
            }
          >
            <span className="shrink-0">{layout === 'Cards' ? 'Filters and sort' : 'Filters'}</span>
            <span className="ml-auto inline-flex items-center gap-1 text-right text-xs wrap-anywhere text-slate-600">
              {filtered || PAYMENT_COLUMNS[key]}
              {!filtered && <ActionIcon name={direction === 'descending' ? 'down' : 'up'} />}
            </span>
            <svg
              aria-hidden="true"
              className="size-4 shrink-0 group-aria-expanded:rotate-180"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="m3 6 5 5 5-5" />
            </svg>
          </button>
          <div id="payment-filters" className={expanded ? 'max-md:pb-4' : 'max-md:hidden'}>
            <IncomeFilters income={income} securities={securities} />
          </div>
        </div>
        {error && <LoadError message={error} onRetry={reload} className="px-4 pb-6 sm:px-6" />}
        {page?.total === 0 && (
          <div className="border-t border-slate-200 px-4 py-8 text-center text-sm text-slate-600">
            <p>{filtered ? 'No payments match these filters.' : 'No income recorded yet.'}</p>
            {!filtered && onVoid && (
              <p className="mt-1">
                Record a dividend or distribution, or import a CSV from your broker.
              </p>
            )}
          </div>
        )}
        {page && page.total > 0 && (
          <>
            {page.items.length ? (
              <PaymentRecords
                income={income}
                items={page.items}
                names={new Map(securities.map((s) => [s.ticker, s.name]))}
                onVoid={onVoid}
              />
            ) : (
              <div className="space-y-3 px-4 pb-5 text-sm sm:px-6">
                <p>This page no longer has any payments.</p>
                <Button variant="secondary" onClick={() => changePage(0)}>
                  Show first page
                </Button>
              </div>
            )}
            <div inert={isRefreshing}>
              <Pagination
                total={page.total}
                offset={page.offset}
                pageSize={page.limit}
                onChange={changePage}
              />
            </div>
          </>
        )}
      </section>
    </>
  )
}
