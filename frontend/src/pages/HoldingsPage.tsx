import { useCallback, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'

import { listHoldings } from '../api/holdings'
import AsOfNotice from '../components/AsOfNotice'
import ActionIcon from '../components/ui/ActionIcon'
import Button from '../components/ui/Button'
import SummaryLoading from '../components/ui/SummaryLoading'
import ViewSwitch from '../components/ui/ViewSwitch'
import HoldingsFilters from '../components/HoldingsFilters'
import HoldingsSummary from '../components/HoldingsSummary'
import HoldingsTable from '../components/HoldingsTable'
import LoadError from '../components/ui/LoadError'
import MarketData from '../components/MarketData'
import OversoldWarning from '../components/OversoldWarning'
import ColumnPicker from '../features/holdings/ColumnPicker'
import { HOLDING_COLUMNS } from '../features/holdings/columns'
import PositionCards from '../features/holdings/PositionCards'
import SetupLink from '../features/onboarding/SetupLink'
import type { HoldingSort, SavedView } from '../features/savedViews/api'
import SavedViewPage from '../features/savedViews/SavedViewPage'
import SavedViews from '../features/savedViews/SavedViews'
import { holdingsView } from '../features/savedViews/settings'
import { useApiQuery } from '../hooks/useApiQuery'
import { LAYOUTS, useTableLayout } from '../hooks/useTableLayout'
import { useToday } from '../hooks/useToday'
import PageLayout from '../layouts/PageLayout'
import { formatDate } from '../lib/format'
import {
  NO_FILTERS,
  assetClassesOf,
  countClosed,
  filterHoldings,
  hasFilters,
  sectorsOf,
  selectByStatus,
} from '../lib/holdings'
import { HEADER_LINK, MUTED_TEXT } from '../lib/styles'
import { nextSort, type SortDirection } from '../lib/sorting'
import { priceCoverage } from '../lib/valuation'
import { ROUTES } from '../routes'

function HoldingsPage() {
  return <SavedViewPage page="holdings">{(view) => <Positions view={view} />}</SavedViewPage>
}

function Positions({ view }: { view?: SavedView }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const [settings, setSettings] = useState(() => holdingsView(view?.settings))
  const filters = {
    search: settings.search,
    sector: settings.sector,
    assetClass: settings.asset_class,
  }
  const showClosed = view ? settings.show_closed : searchParams.get('closed') === '1'
  const asOf = settings.as_of ?? ''
  const sort = settings.sort ? { key: settings.sort, direction: settings.direction } : null
  const [layout, setLayout] = useTableLayout()
  const columns = HOLDING_COLUMNS.filter(
    ({ sortKey }) => !settings.hidden_columns.includes(sortKey),
  )
  const today = useToday()

  function setSort(key: HoldingSort, direction: SortDirection = nextSort(sort, key).direction) {
    setSettings({ ...settings, sort: key, direction })
  }

  function applyColumns(hidden: HoldingSort[]) {
    const reset = settings.sort && hidden.includes(settings.sort)
    setSettings({
      ...settings,
      hidden_columns: hidden,
      sort: reset ? null : settings.sort,
      direction: reset ? 'ascending' : settings.direction,
    })
  }

  const loadAllHoldings = useCallback(
    (signal: AbortSignal) => listHoldings({ includeClosed: true, asOf }, signal),
    [asOf],
  )
  const { state, reload } = useApiQuery(loadAllHoldings)

  const holdings = state.status === 'loaded' ? state.data : null
  const listed = holdings ? selectByStatus(holdings, showClosed) : []
  const shown = filterHoldings(listed, filters)
  const coverage = priceCoverage(shown)

  function setAsOf(value: string) {
    setSettings({ ...settings, as_of: value || null })
  }

  function setFilters({ search, sector, assetClass }: typeof filters) {
    setSettings({ ...settings, search, sector, asset_class: assetClass })
  }

  function setShowClosed(show: boolean) {
    if (view) {
      setSettings({ ...settings, show_closed: show })
      return
    }
    const next = new URLSearchParams(searchParams)
    if (show) next.set('closed', '1')
    else next.delete('closed')
    setSearchParams(next, { replace: true, state: location.state })
  }

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center justify-between gap-3 max-sm:mb-4">
        <h1 className="text-2xl font-semibold">Holdings</h1>
        <Link className={HEADER_LINK} to={ROUTES.catalogue}>
          <ActionIcon name="catalogue" />
          Security catalogue
        </Link>
      </div>
      {asOf !== '' && <AsOfNotice asOf={asOf} onBackToToday={() => setAsOf('')} />}
      {state.status === 'loading' && (
        <div className="space-y-3 max-sm:mb-4 sm:space-y-4">
          <SummaryLoading section="holdings" />
          <div
            aria-hidden="true"
            className="grid h-32 content-center gap-3 rounded-lg border border-slate-200 bg-white px-5 md:h-24 lg:h-22"
          >
            <div className="h-4 w-1/3 max-w-40 rounded bg-slate-200" />
            <div className="h-2 w-3/4 max-w-96 rounded bg-slate-100" />
          </div>
        </div>
      )}
      {holdings && holdings.length > 0 && (
        <div className="space-y-3 empty:hidden max-sm:mb-4 sm:space-y-4">
          <OversoldWarning holdings={holdings} />
          <HoldingsSummary holdings={shown} />
          <MarketData coverage={coverage} compact />
        </div>
      )}

      <section className="min-w-0 rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-2 px-3 py-3 text-sm sm:gap-3 sm:px-6 sm:py-4">
          <div className="mr-auto flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Positions</h2>
            {holdings && (
              <span
                aria-live="polite"
                aria-atomic="true"
                className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-600"
              >
                {shown.length === listed.length
                  ? shown.length
                  : shown.length + ' of ' + listed.length}
                <span className="sr-only"> positions shown</span>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 max-md:order-last max-md:w-full">
            <ViewSwitch
              label="Positions layout"
              options={LAYOUTS}
              value={layout}
              onChange={setLayout}
            />
            <ColumnPicker
              hidden={settings.hidden_columns}
              sort={settings.sort}
              onApply={applyColumns}
            />
          </div>
          <SavedViews
            active={view}
            current={{ ...settings, show_closed: showClosed, search: filters.search.trim() }}
          />
        </div>
        <HoldingsFilters
          filters={filters}
          sectors={holdings ? sectorsOf(holdings) : []}
          assetClasses={holdings ? assetClassesOf(holdings) : []}
          showClosed={showClosed}
          closedCount={holdings ? countClosed(holdings) : 0}
          asOf={asOf}
          today={today}
          onAsOfChange={setAsOf}
          onFiltersChange={setFilters}
          onShowClosedChange={setShowClosed}
        />

        {state.status === 'error' && (
          <LoadError message={state.message} onRetry={reload} className="px-6 pb-6" />
        )}

        {holdings && holdings.length === 0 && asOf !== '' && (
          <p className={`px-6 pb-6 ${MUTED_TEXT}`}>
            Nothing had been traded by {formatDate(asOf)}.
          </p>
        )}

        {holdings && holdings.length === 0 && asOf === '' && (
          <p className={`px-6 pb-6 ${MUTED_TEXT}`}>
            No positions yet. <SetupLink />
          </p>
        )}

        {holdings && holdings.length > 0 && listed.length === 0 && (
          <div className="flex flex-wrap items-center gap-3 px-4 pb-4 sm:px-6">
            <p className={MUTED_TEXT}>No open positions.</p>
            <Button variant="secondary" onClick={() => setShowClosed(true)}>
              View closed positions
            </Button>
          </div>
        )}

        {listed.length > 0 && shown.length === 0 && (
          <div className="space-y-3 px-6 pb-6">
            <p className={MUTED_TEXT}>No positions match the search and filters.</p>
            {hasFilters(filters) && (
              <Button variant="secondary" onClick={() => setFilters(NO_FILTERS)}>
                Clear filters
              </Button>
            )}
          </div>
        )}

        {shown.length > 0 && (
          <>
            {layout === 'Cards' ? (
              <PositionCards holdings={shown} columns={columns} sort={sort} onSort={setSort} />
            ) : (
              <HoldingsTable holdings={shown} columns={columns} sort={sort} onSort={setSort} />
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 empty:hidden sm:px-6">
              {!settings.hidden_columns.includes('day_change') && (
                <p>
                  Day change compares the latest close with the previous weekday, adjusted for
                  splits.
                </p>
              )}
              {!settings.hidden_columns.includes('weight') && (
                <p>
                  Weights use all priced holdings in each currency before filters, excluding cash.
                </p>
              )}
            </div>
          </>
        )}
      </section>
    </PageLayout>
  )
}

export default HoldingsPage
