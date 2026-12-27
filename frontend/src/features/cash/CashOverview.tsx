import { Link } from 'react-router'

import type { Holding } from '../../api/types'
import PortfolioValueHistory from '../../components/PortfolioValueHistory'
import Alert from '../../components/ui/Alert'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatCurrency, formatDate, NO_VALUE } from '../../lib/format'
import { sumMoney } from '../../lib/holdings'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { priceCoverage } from '../../lib/valuation'
import { ROUTES } from '../../routes'
import { getCashBalances } from './api'
import type { CashBalance } from './api'

function CurrencySummary({ cash, holdings }: { cash: CashBalance; holdings: Holding[] }) {
  const { currency, balance, deposits, withdrawals, first_shortfall_on, oversold } = cash
  if (first_shortfall_on || oversold) {
    return (
      <Alert variant="info">
        {currency} cash history is incomplete.{' '}
        {first_shortfall_on
          ? 'Check for missing deposits on or before ' + formatDate(first_shortfall_on) + '.'
          : 'Check sales that exceeded the units held.'}{' '}
        <Link to={ROUTES.cash} className={TEXT_LINK}>
          Review cash
        </Link>
      </Alert>
    )
  }

  const coverage = priceCoverage(holdings)
  const value = coverage.missing.length
    ? null
    : sumMoney([balance, ...coverage.priced.map((h) => h.market_value)])
  const net = sumMoney([deposits, '-' + withdrawals])
  return (
    <section
      aria-label={currency + ' portfolio value'}
      className="rounded-lg border border-slate-200 bg-white px-5 py-4"
    >
      <div className="flex flex-col items-start gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
        <dl className="grid w-full grid-cols-2 gap-4 tabular-nums wrap-anywhere sm:grid-cols-3 md:flex-1">
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-sm font-medium text-slate-600">Portfolio value ({currency})</dt>
            <dd className="mt-1 text-2xl font-semibold">
              {value === null ? NO_VALUE : formatCurrency(value, currency)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-600">Cash balance</dt>
            <dd className="mt-1 text-xl font-semibold">{formatCurrency(balance, currency)}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-600">Net deposits</dt>
            <dd className="mt-1 text-xl font-semibold">{formatCurrency(net, currency)}</dd>
          </div>
        </dl>
        <Link to={ROUTES.cash} className={TEXT_LINK + ' text-sm'}>
          View cash activity
        </Link>
      </div>
      <p className={MUTED_TEXT + ' mt-2'}>
        {value === null
          ? 'Portfolio value needs a price for every open position.'
          : coverage.stale.length
            ? 'Includes cash and holdings valued with stale prices.'
            : 'Includes cash and the market value of holdings.'}
      </p>
    </section>
  )
}

export default function CashOverview({ holdings }: { holdings: Holding[] }) {
  const { state, reload } = useApiQuery(getCashBalances)
  if (state.status === 'loading') return <p className={MUTED_TEXT}>Loading cash…</p>
  if (state.status === 'error')
    return <LoadError message={'Could not load cash. ' + state.message} onRetry={reload} />
  if (!state.data.length) return null
  return (
    <>
      {state.data.map((cash) => (
        <CurrencySummary
          key={cash.currency}
          cash={cash}
          holdings={holdings.filter((h) => h.currency === cash.currency)}
        />
      ))}
      <PortfolioValueHistory currencies={state.data.map((cash) => cash.currency)} />
    </>
  )
}
