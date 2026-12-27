import type { ReactNode } from 'react'
import { Link } from 'react-router'

import type { User } from '../../api/types'
import Badge from '../../components/ui/Badge'
import { formatCurrency, formatDate, formatQuantity } from '../../lib/format'
import { can } from '../../lib/roles'
import { TEXT_LINK } from '../../lib/styles'
import { ROUTES, securityPath } from '../../routes'
import type { QualityIssue } from './api'
import type { Review, ReviewLink } from './review'

interface Action {
  label: string
  path: string
  target?: Omit<ReviewLink, 'fromQuality'>
}

interface Finding {
  title: string
  label: string
  detail: ReactNode
  guidance: string
  action: Action
  secondary?: Action
}

function Figures({ items }: { items: { label: string; value: string; date?: string }[] }) {
  return (
    <dl className="my-3 flex flex-wrap gap-x-8 gap-y-3 text-sm tabular-nums sm:gap-x-12">
      {items.map(({ label, value, date }) => (
        <div key={label}>
          <dt className="text-xs font-medium text-slate-600">{label}</dt>
          <dd className="mt-0.5 font-semibold">
            {value}
            {date && (
              <span className="mt-0.5 block text-xs font-normal text-slate-600">
                {formatDate(date)}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function describe(issue: QualityIssue, user: User): Finding {
  const { currency } = issue
  const operations = can(user, 'import_trades')
  const cashPath = ROUTES.cash + '?currency=' + currency
  switch (issue.kind) {
    case 'cash_shortfall': {
      const money = (value: string) => formatCurrency(value, currency)
      return {
        title: currency + ' cash',
        label: 'Cash shortfall',
        detail: (
          <Figures
            items={[
              {
                label: 'First negative close',
                value: money(issue.first_balance),
                date: issue.first_shortfall_on,
              },
              { label: 'Lowest close', value: money(issue.lowest_balance), date: issue.lowest_on },
              { label: 'Current balance', value: money(issue.current_balance) },
            ]}
          />
        ),
        guidance: operations
          ? 'Check the first shortfall against your statement. Use the original date and amount for any missing transfer.'
          : 'Compare deposits, withdrawals and trades with your statement. Ask Operations to correct any discrepancies.',
        action: {
          label: 'Review ' + currency + ' history',
          path: cashPath,
          target: { cashDate: issue.first_shortfall_on },
        },
        secondary: { label: 'Open current cash', path: cashPath },
      }
    }
    case 'missing_deposit':
      return {
        title: currency + ' cash',
        label: 'No deposit recorded',
        detail: (
          <p>
            Trading began on {formatDate(issue.first_trade_on)} without a recorded {currency}{' '}
            deposit.
          </p>
        ),
        guidance: operations
          ? 'Check the original funding on your statement before recording a transfer.'
          : 'Ask Operations to check the original funding against your statement.',
        action: { label: 'Review ' + currency + ' cash', path: cashPath },
      }
    case 'oversold':
      return {
        title: issue.ticker + ' sale #' + issue.trade_id,
        label: 'Oversold',
        detail: (
          <>
            <p>
              {formatDate(issue.trade_date)} · {currency}
              {issue.affected_sales > 1 &&
                ' · First of ' + issue.affected_sales + ' affected sales'}
            </p>
            <Figures
              items={[
                { label: 'Units sold', value: formatQuantity(issue.quantity) },
                { label: 'Units held', value: formatQuantity(issue.available) },
                { label: 'Excess units', value: formatQuantity(issue.excess) },
              ]}
            />
          </>
        ),
        guidance: operations
          ? 'Check earlier purchases, split dates and the sale quantity before correcting a trade.'
          : 'Check earlier purchases, splits and the sale quantity with Operations.',
        action: {
          label: 'Review trade #' + issue.trade_id,
          path: ROUTES.trades,
          target: {
            trade: {
              ticker: issue.ticker,
              date: issue.trade_date,
              id: issue.trade_id,
              number: issue.day_trade_number,
            },
          },
        },
        secondary: { label: 'View ' + issue.ticker + ' history', path: securityPath(issue.ticker) },
      }
    case 'missing_price':
    case 'stale_price': {
      const manage = can(user, 'manage_securities')
      return {
        title: issue.ticker + ' · ' + issue.name,
        label: issue.kind === 'missing_price' ? 'Missing price' : 'Stale price',
        detail: (
          <p>
            {formatQuantity(issue.quantity)} {Number(issue.quantity) === 1 ? 'unit' : 'units'} in{' '}
            {currency}.{' '}
            {issue.price_date ? (
              <>
                Valuations use the close from {formatDate(issue.price_date)}, more than three
                weekdays ago.
              </>
            ) : (
              'No closing price is available to value this position.'
            )}
          </p>
        ),
        guidance: manage
          ? 'Verify the ticker and check again after the next weekday price update.'
          : 'If the next price update leaves this unresolved, ask Operations to verify the ticker.',
        action: { label: 'View ' + issue.ticker + ' prices', path: securityPath(issue.ticker) },
        secondary: manage
          ? {
              label: 'Check ' + issue.ticker + ' in catalogue',
              path: ROUTES.catalogue,
              target: { catalogueTicker: issue.ticker },
            }
          : undefined,
      }
    }
  }
}

interface Props {
  issue: QualityIssue
  user: User
  review: Review
}

export default function IssueRow({ issue, user, review }: Props) {
  const { title, label, detail, guidance, action, secondary } = describe(issue, user)
  const warning = issue.kind === 'stale_price' || issue.kind === 'missing_deposit'
  return (
    <li className="flex flex-col gap-3 p-4 text-sm wrap-anywhere sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:p-6">
      <div className="min-w-0 max-w-2xl">
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-base font-semibold">{title}</h3>
          <Badge tone={warning ? 'warning' : 'negative'}>{label}</Badge>
        </div>
        <div className="leading-6 text-slate-800 tabular-nums">{detail}</div>
        <p className="mt-1 leading-6 text-slate-600">{guidance}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:w-48 sm:shrink-0 sm:flex-col sm:items-end">
        <Link
          className="inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 font-medium hover:bg-slate-50 sm:min-h-10"
          to={action.path}
          state={{ fromQuality: review, ...action.target } satisfies ReviewLink}
        >
          {action.label} <span aria-hidden="true">→</span>
        </Link>
        {secondary && (
          <Link
            className={TEXT_LINK + ' py-2'}
            to={secondary.path}
            state={{ fromQuality: review, ...secondary.target } satisfies ReviewLink}
          >
            {secondary.label}
          </Link>
        )}
      </div>
    </li>
  )
}
