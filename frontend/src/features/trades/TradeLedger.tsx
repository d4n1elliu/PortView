import { useRef } from 'react'

import { exportTrades } from '../../api/trades'
import DownloadButton from '../../components/DownloadButton'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import SummaryLoading from '../../components/ui/SummaryLoading'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { PAGE_SIZE } from '../../config'
import { LAYOUTS } from '../../hooks/useTableLayout'
import { formatCount, formatRange } from '../../lib/format'
import { MUTED_TEXT } from '../../lib/styles'
import { hasTradeFilters } from '../../lib/trades'
import SetupLink from '../onboarding/SetupLink'
import SavedViews from '../savedViews/SavedViews'
import { tradesView } from '../savedViews/settings'
import TradeFilters from './TradeFilters'
import TradeOverview from './TradeOverview'
import TradeRecords, { type TradeActions } from './TradeRecords'
import type { useTradeLedger } from './useTradeLedger'

interface Props {
  ledger: ReturnType<typeof useTradeLedger>
  tickers?: string[]
  canExport: boolean
  actions?: TradeActions
}

export default function TradeLedger({ ledger, tickers, canExport, actions }: Props) {
  const {
    view,
    fixedTicker,
    query,
    trades,
    isRefreshing,
    layout,
    setLayout,
    setOffset,
    reviewId,
    onFilter,
    onSort,
    reloadTrades,
  } = ledger
  const heading = useRef<HTMLHeadingElement>(null)
  const page = trades.status === 'loaded' ? trades.data : null
  const filtered = hasTradeFilters(query.filters)
  const emptyHistory = fixedTicker && !filtered && page?.total === 0

  function changePage(next: number) {
    setOffset(next)
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <>
      {!fixedTicker && trades.status === 'loading' && <SummaryLoading section="trades" />}
      {page && !fixedTicker && (
        <TradeOverview page={page} filtered={filtered} busy={isRefreshing} />
      )}
      <section
        className="min-w-0 overflow-clip rounded-xl border border-slate-200 bg-white"
        aria-busy={isRefreshing}
      >
        <div className="flex flex-wrap items-center gap-3 px-3 py-4 sm:px-6">
          <div className="mr-auto flex flex-wrap items-center gap-2 max-sm:flex-col max-sm:items-start max-sm:gap-0.5">
            <h2
              ref={heading}
              tabIndex={-1}
              className="scroll-mt-5 text-base font-semibold sm:text-lg"
            >
              {fixedTicker ? 'Trade history' : 'Trade records'}
            </h2>
            <span aria-live="polite" className="text-xs tabular-nums text-slate-600">
              {isRefreshing
                ? 'Updating…'
                : page &&
                  page.items.length > 0 &&
                  (fixedTicker && page.total <= PAGE_SIZE
                    ? formatCount(page.total, 'trade', 'trades')
                    : formatRange(page.offset, page.items.length, page.total))}
            </span>
          </div>
          {(!fixedTicker || (canExport && !emptyHistory)) && (
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm max-md:order-last max-md:w-full max-md:justify-between">
              {!fixedTicker && <SavedViews active={view} current={tradesView(query)} />}
              {canExport && (
                <DownloadButton
                  label="Export CSV"
                  fileName={fixedTicker ? fixedTicker + '-trades.csv' : 'trades.csv'}
                  download={() => exportTrades(ledger.requestQuery)}
                />
              )}
            </div>
          )}
          {!emptyHistory && (
            <ViewSwitch
              label="Trade layout"
              options={LAYOUTS}
              value={layout}
              onChange={setLayout}
            />
          )}
        </div>
        {!emptyHistory && (
          <TradeFilters
            query={query}
            tickers={tickers}
            cards={layout === 'Cards'}
            onFilter={onFilter}
            onSort={onSort}
          />
        )}
        {fixedTicker && trades.status === 'loading' && (
          <p role="status" className={MUTED_TEXT + ' px-4 pb-6 sm:px-6'}>
            Loading trades…
          </p>
        )}
        {trades.status === 'error' && (
          <LoadError
            message={trades.message}
            onRetry={reloadTrades}
            className="px-4 pb-6 sm:px-6"
          />
        )}
        {page && page.total === 0 && (
          <div className="border-t border-slate-200 px-4 py-8 text-center text-sm text-slate-600">
            {filtered ? (
              <p>No trades match the filters.</p>
            ) : fixedTicker ? (
              <p>No trades recorded for {fixedTicker}.</p>
            ) : (
              <p>
                No trades yet. <SetupLink />
              </p>
            )}
          </div>
        )}
        {page && page.total > 0 && (
          <>
            {page.items.length ? (
              <TradeRecords
                trades={page.items}
                singleSecurity={!!fixedTicker}
                reviewId={reviewId}
                cards={layout === 'Cards'}
                sort={query.sort}
                onSort={onSort}
                actions={actions}
              />
            ) : (
              <div className="space-y-3 px-4 pb-5 text-sm sm:px-6">
                <p>This page no longer has any trades.</p>
                <Button variant="secondary" onClick={() => changePage(0)}>
                  Show first page
                </Button>
              </div>
            )}
            <div inert={isRefreshing}>
              <Pagination
                offset={page.offset}
                pageSize={PAGE_SIZE}
                total={page.total}
                onChange={changePage}
              />
            </div>
          </>
        )}
      </section>
    </>
  )
}
