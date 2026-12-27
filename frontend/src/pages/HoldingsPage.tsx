import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { listHoldings } from '../api/holdings'
import AsOfNotice from '../components/AsOfNotice'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import HoldingsFilters from '../components/HoldingsFilters'
import HoldingsSummary from '../components/HoldingsSummary'
import HoldingsTable from '../components/HoldingsTable'
import LoadError from '../components/ui/LoadError'
import MarketData from '../components/MarketData'
import OversoldWarning from '../components/OversoldWarning'
import type { SavedView } from '../features/savedViews/api'
import SavedViewPage from '../features/savedViews/SavedViewPage'
import SavedViews from '../features/savedViews/SavedViews'
import { holdingsView } from '../features/savedViews/settings'
import { useApiQuery } from '../hooks/useApiQuery'
import { useToday } from '../hooks/useToday'
import PageLayout from '../layouts/PageLayout'
import { formatCount, formatDate } from '../lib/format'
import {
  NO_FILTERS,
  assetClassesOf,
  countClosed,
  filterHoldings,
  hasFilters,
  sectorsOf,
  selectByStatus,
} from '../lib/holdings'
import { MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { nextSort } from '../lib/sorting'
import { priceCoverage } from '../lib/valuation'
import { ROUTES } from '../routes'

function HoldingsPage() {
  return <SavedViewPage page="holdings">{(view) => <Positions view={view} />}</SavedViewPage>
}

function Positions({ view }: { view?: SavedView }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const [settings, setSettings] = useState(() => holdingsView(view?.settings))
  const filters = {
    search: settings.search,
    sector: settings.sector,
    assetClass: settings.asset_class,
  }
  const showClosed = view ? settings.show_closed : searchParams.get('closed') === '1'
  const asOf = settings.as_of ?? ''
  const sort = settings.sort ? { key: settings.sort, direction: settings.direction } : null
  const today = useToday()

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
    setSearchParams(next, { replace: true })
  }

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Holdings</h1>
        <Link className={TEXT_LINK + ' text-sm'} to={ROUTES.catalogue}>
          Security catalogue
        </Link>
      </div>
      {asOf !== '' && <AsOfNotice asOf={asOf} onBackToToday={() => setAsOf('')} />}
      {holdings && <OversoldWarning holdings={holdings} />}
      <MarketData coverage={coverage} />
      {holdings && <HoldingsSummary holdings={shown} coverage={coverage} />}

      <Card
        title="Positions"
        padded={false}
        aside={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {holdings && positionCount(shown.length, listed.length)}
            <SavedViews
              active={view}
              current={{ ...settings, show_closed: showClosed, search: filters.search.trim() }}
            />
          </div>
        }
      >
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

        {state.status === 'loading' && (
          <p className={`px-6 pb-6 ${MUTED_TEXT}`}>Loading holdings…</p>
        )}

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
            No positions yet.{' '}
            <Link to={ROUTES.trades} className={TEXT_LINK}>
              Record or import trades
            </Link>{' '}
            to get started.
          </p>
        )}

        {holdings && holdings.length > 0 && listed.length === 0 && (
          <p className={`px-6 pb-6 ${MUTED_TEXT}`}>
            No open positions. Tick "Show closed positions" to see the ones that have been sold.
          </p>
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
          <HoldingsTable
            holdings={shown}
            sort={sort}
            onSort={(key) => {
              const { direction } = nextSort(sort, key)
              setSettings({ ...settings, sort: key, direction })
            }}
          />
        )}
      </Card>
    </PageLayout>
  )
}

/** "10 positions", or "3 of 10 positions" when filters hide some. */
function positionCount(shown: number, total: number): string {
  const count = formatCount(total, 'position', 'positions')
  return shown === total ? count : `${shown} of ${count}`
}

export default HoldingsPage
