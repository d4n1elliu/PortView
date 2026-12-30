import { Link } from 'react-router'

import type { Holding } from '../../api/types'
import ValuationSummary from '../../components/ValuationSummary'
import ActionIcon from '../../components/ui/ActionIcon'
import Alert from '../../components/ui/Alert'
import { formatCurrency, formatDate, NO_VALUE } from '../../lib/format'
import { sumMoney } from '../../lib/holdings'
import { ACTION_BUTTON, INVERSE_ACTION_BUTTON } from '../../lib/styles'
import {
  priceCoverage,
  summariseProfit,
  summariseValuation,
  type PriceCoverage,
} from '../../lib/valuation'
import { ROUTES } from '../../routes'
import type { CashBalance } from '../cash/api'
import PortfolioMix from './PortfolioMix'

interface CurrencyProps {
  cash: CashBalance
  coverage: PriceCoverage
  multiple: boolean
}

function CurrencySummary({ cash, coverage, multiple }: CurrencyProps) {
  const { currency, balance, deposits, withdrawals, first_shortfall_on, oversold } = cash
  const cashPath = multiple ? ROUTES.cash + '?currency=' + currency : ROUTES.cash
  if (first_shortfall_on || oversold) {
    return (
      <Alert variant="info">
        {currency} cash history is incomplete.{' '}
        {first_shortfall_on
          ? 'Check for missing deposits on or before ' + formatDate(first_shortfall_on) + '.'
          : 'Check sales that exceeded the units held.'}{' '}
        <Link to={cashPath} className={ACTION_BUTTON}>
          Review cash
        </Link>
      </Alert>
    )
  }

  const value = coverage.missing.length
    ? null
    : sumMoney([balance, ...coverage.priced.map((h) => h.market_value)])
  const net = sumMoney([deposits, '-' + withdrawals])
  const showMix = value !== null && value > 0 && Number(balance) >= 0 && coverage.priced.length > 0
  const balances = (
    <dl className="@container flex flex-wrap gap-x-4 gap-y-2 tabular-nums wrap-anywhere">
      <div className="max-w-full flex-auto">
        <dt className="text-sm">Cash balance</dt>
        <dd className="mt-1 text-[clamp(0.875rem,9cqi,1rem)] font-semibold tracking-tight sm:text-xl">
          {formatCurrency(balance, currency)}
        </dd>
      </div>
      <div className="max-w-full flex-auto">
        <dt className="text-sm">Net deposits</dt>
        <dd className="mt-1 text-[clamp(0.875rem,9cqi,1rem)] font-semibold tracking-tight sm:text-xl">
          {formatCurrency(net, currency)}
        </dd>
      </div>
    </dl>
  )
  return (
    <section
      aria-label={currency + ' portfolio value'}
      className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200"
    >
      {showMix ? (
        <div className="grid lg:grid-cols-[5fr_6fr]">
          <div className="flex min-w-0 flex-col justify-between gap-4 bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 px-4 py-5 text-white min-[22rem]:px-5 sm:px-7 sm:py-6">
            <dl className="@container wrap-anywhere">
              <dt className="text-sm font-medium text-slate-200">Portfolio value ({currency})</dt>
              <dd className="mt-1 text-[clamp(0.875rem,9cqi,2.5rem)] leading-tight font-semibold tracking-tight tabular-nums">
                {formatCurrency(value, currency)}
              </dd>
            </dl>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
              {coverage.stale.length > 0 ? (
                <span className="text-amber-200">Includes stale prices</span>
              ) : (
                <span className="text-slate-300">{coverage.dates}</span>
              )}
              <Link to={cashPath} className={INVERSE_ACTION_BUTTON}>
                View cash activity
                <ActionIcon name="right" />
              </Link>
            </div>
            <div className="border-t border-white/20 pt-4 [&_dt]:text-slate-300">{balances}</div>
          </div>
          <PortfolioMix
            holdings={coverage.priced}
            currency={currency}
            cash={Number(balance)}
            total={value}
          />
        </div>
      ) : (
        <div className="grid items-center gap-4 px-4 py-4 text-sm text-slate-600 sm:px-6 md:grid-cols-[1fr_2fr_auto] [&_dd]:text-slate-900">
          <dl className="@container wrap-anywhere">
            <dt className="font-medium">Portfolio value ({currency})</dt>
            <dd className="mt-1 text-[clamp(0.875rem,9cqi,1.5rem)] font-semibold tracking-tight tabular-nums">
              {value === null ? NO_VALUE : formatCurrency(value, currency)}
            </dd>
          </dl>
          {balances}
          <Link to={cashPath} className={ACTION_BUTTON}>
            View cash activity
          </Link>
          {value === null && (
            <p className="col-span-full text-amber-800">
              Portfolio value needs a price for every open position.
            </p>
          )}
        </div>
      )}
    </section>
  )
}

interface Props {
  holdings: Holding[]
  balances: CashBalance[]
  currency: string | null
  coverage: PriceCoverage
}

export default function PortfolioOverview({ holdings, balances, currency, coverage }: Props) {
  const multiple = balances.length > 1
  const primary = balances.find((item) => item.currency === currency)
  const { priced, total } = coverage
  return (
    <>
      {primary && <CurrencySummary cash={primary} coverage={coverage} multiple={multiple} />}
      {currency ? (
        <ValuationSummary
          summary={priced.length === 0 && total > 0 ? null : summariseValuation(priced)}
          profit={summariseProfit(holdings)}
          currency={currency}
        />
      ) : (
        holdings.length > 0 && (
          <Alert variant="warning">
            The positions use more than one currency, so they cannot be added together.
          </Alert>
        )
      )}
      {balances
        .filter((item) => item.currency !== currency)
        .map((cash) => (
          <CurrencySummary
            key={cash.currency}
            cash={cash}
            multiple={multiple}
            coverage={priceCoverage(holdings.filter((h) => h.currency === cash.currency))}
          />
        ))}
    </>
  )
}
