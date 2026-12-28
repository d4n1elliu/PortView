import { useCallback } from 'react'
import { Link } from 'react-router'

import { getHolding } from '../../api/holdings'
import { getSecurityHistory } from '../../api/securities'
import CorporateActions from '../../components/CorporateActions'
import SecurityResearch from '../../components/SecurityResearch'
import LoadError from '../../components/ui/LoadError'
import NotFoundNote from '../../components/ui/NotFoundNote'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useAuth } from '../../lib/auth'
import { can } from '../../lib/roles'
import { HEADER_LINK, MUTED_TEXT } from '../../lib/styles'
import { recordTradePath, ROUTES, watchlistPath } from '../../routes'
import TradeLedger from '../trades/TradeLedger'
import { useTradeLedger } from '../trades/useTradeLedger'
import PriceHistory from './PriceHistory'
import { PositionDetails, SecuritySummary } from './SecuritySummary'

export default function SecurityDetails({ ticker }: { ticker: string }) {
  const { state: auth } = useAuth()
  const user = auth.status === 'signedIn' ? auth.user : null
  const load = useCallback((signal: AbortSignal) => getHolding(ticker, signal), [ticker])
  const { state, reload } = useApiQuery(load, { keepPreviousData: true })
  const holding = state.status === 'loaded' ? state.data : null
  const loadHistory = useCallback(
    (signal: AbortSignal) => getSecurityHistory(ticker, signal),
    [ticker],
  )
  const prices = useApiQuery(loadHistory, { keepPreviousData: true })
  const history = prices.state.status === 'loaded' ? prices.state.data : undefined
  const hasChart = history ? history.prices.length > 1 : prices.state.status === 'loading'
  const showPosition =
    hasChart || !history || history.events.length > 0 || Number(holding?.cash_income) > 0

  function refresh() {
    reload()
    prices.reload()
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1 wrap-anywhere">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold">{ticker}</h1>
            {holding && <p className="font-medium text-slate-700">{holding.security_name}</p>}
          </div>
          {holding && (
            <p className={MUTED_TEXT}>
              {holding.sector} · {holding.asset_class} · {holding.currency}
            </p>
          )}
        </div>
        {holding && (
          <div className="flex flex-wrap gap-2">
            <Link className={HEADER_LINK} to={watchlistPath(ticker)}>
              Manage watchlist
            </Link>
            {can(user, 'import_trades') && (
              <Link
                className="inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 sm:min-h-10"
                to={recordTradePath(ticker)}
              >
                Record trade
              </Link>
            )}
          </div>
        )}
      </div>
      {state.status === 'loading' && <p className={MUTED_TEXT}>Loading {ticker}…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && !holding && (
        <NotFoundNote
          message={`No security has the ticker ${ticker}.`}
          backTo={ROUTES.holdings}
          backLabel="Back to Holdings"
        />
      )}
      {holding && (
        <>
          <SecuritySummary holding={holding} history={history} />
          <div
            className={
              'grid items-start gap-5 sm:gap-6 ' +
              (hasChart
                ? 'sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)] lg:grid-rows-[auto_1fr]'
                : 'md:grid-cols-2')
            }
          >
            <div
              className={hasChart ? 'min-w-0 sm:col-span-2 lg:col-span-1 lg:row-span-2' : 'min-w-0'}
            >
              <PriceHistory
                ticker={ticker}
                currency={holding.currency}
                state={prices.state}
                onRetry={prices.reload}
              />
            </div>
            {showPosition && (
              <div className={hasChart ? 'min-w-0' : 'min-w-0 md:row-span-2'}>
                <PositionDetails holding={holding} />
              </div>
            )}
            <CorporateActions ticker={ticker} onChanged={refresh} />
          </div>
          {user?.ai_enabled && <SecurityResearch ticker={ticker} />}
          <SecurityTrades ticker={ticker} canExport={can(user, 'export_trades')} />
        </>
      )}
    </>
  )
}

function SecurityTrades({ ticker, canExport }: { ticker: string; canExport: boolean }) {
  const ledger = useTradeLedger({ fixedTicker: ticker })
  return <TradeLedger ledger={ledger} canExport={canExport} />
}
