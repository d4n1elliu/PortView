import { Link } from 'react-router'

import type { Holding } from '../../api/types'
import ValuationSummary from '../../components/ValuationSummary'
import ActionIcon from '../../components/ui/ActionIcon'
import Alert from '../../components/ui/Alert'
import { formatCurrency, formatDate, NO_VALUE } from '../../lib/format'
import { sumMoney } from '../../lib/holdings'
import { ACTION_BUTTON, INVERSE_ACTION_BUTTON, SUMMARY_BACKGROUND } from '../../lib/styles'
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
    <dl className="@container flex flex-wrap gap-x-5 gap-y-2 tabular-nums wrap-anywhere">
      <div className="max-w-full flex-auto">
        <dt className="text-sm">Cash balance</dt>
        <dd className="mt-1 text-[min(1rem,9cqi)] font-semibold tracking-tight @sm:text-[min(1.25rem,9cqi)]">
          {formatCurrency(balance, currency)}
        </dd>
      </div>
      <div className="max-w-full flex-auto">
        <dt className="text-sm">Net deposits</dt>
        <dd className="mt-1 text-[min(1rem,9cqi)] font-semibold tracking-tight @sm:text-[min(1.25rem,9cqi)]">
          {formatCurrency(net, currency)}
        </dd>
      </div>
    </dl>
  )
  return (
    <section
      aria-label={currency + ' portfolio value'}
      className="@container/overview overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200"
    >
      {showMix ? (
        <div className="grid @min-[44rem]/overview:grid-cols-[5fr_6fr]">
          <div
            className={
              SUMMARY_BACKGROUND +
              ' flex min-w-0 flex-col justify-between gap-3 p-4 text-white min-[22rem]:px-5 sm:px-6 sm:py-5'
            }
          >
            <dl className="@container wrap-anywhere">
              <dt className="text-sm font-medium text-slate-200">Portfolio value ({currency})</dt>
              <dd className="mt-1 text-[min(2.5rem,9cqi)] leading-tight font-semibold tracking-tight tabular-nums">
                {formatCurrency(value, currency)}
              </dd>
            </dl>
            <div className="border-t border-white/20 pt-3 [&_dt]:text-slate-300">{balances}</div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 text-xs sm:text-sm">
              {coverage.stale.length > 0 ? (
                <span className="inline-flex items-center gap-2 text-amber-200">
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-amber-300"
                  />
                  Includes stale prices
                </span>
              ) : (
                <span className="text-slate-300">{coverage.dates}</span>
              )}
              <Link to={cashPath} className={INVERSE_ACTION_BUTTON}>
                View cash activity
                <ActionIcon name="right" />
              </Link>
            </div>
          </div>
          <PortfolioMix
            holdings={coverage.priced}
            currency={currency}
            cash={Number(balance)}
            total={value}
          />
        </div>
      ) : (
        <div className="grid items-center gap-4 px-4 py-4 text-sm text-slate-600 sm:px-6 @min-[44rem]/overview:grid-cols-[1fr_2fr_auto] [&_dd]:text-slate-900">
          <dl className="@container wrap-anywhere">
            <dt className="font-medium">Portfolio value ({currency})</dt>
            <dd className="mt-1 text-[min(1.5rem,9cqi)] font-semibold tracking-tight tabular-nums">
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
