import type { ReactNode } from 'react'
import { Link } from 'react-router'

import type { User } from '../../api/types'
import Badge from '../../components/ui/Badge'
import { formatCurrency, formatDate, formatQuantity } from '../../lib/format'
import { can } from '../../lib/roles'
import { HEADER_LINK, TEXT_LINK } from '../../lib/styles'
import { ROUTES, securityPath } from '../../routes'
import type { QualityIssue } from './api'
import { issueTypes, type Review, type ReviewLink } from './review'

interface Action {
  label: string
  path: string
  target?: Omit<ReviewLink, 'fromQuality'>
}

interface Finding {
  title: string
  impact: string
  detail: ReactNode
  guidance: string
  action: Action
  secondary?: Action
}

function Figures({ items }: { items: { label: string; value: string; date?: string }[] }) {
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2 tabular-nums">
      {items.map(({ label, value, date }) => (
        <div key={label}>
          <dt className="text-xs font-medium text-slate-600">{label}</dt>
          <dd className="mt-0.5 font-semibold">
            {value}
            {date && (
              <time dateTime={date} className="mt-0.5 block text-xs font-normal text-slate-600">
                {formatDate(date)}
              </time>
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
        impact:
          'Portfolio value and returns including cash are unavailable from the first negative close, even if the balance recovers.',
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
          ? 'Compare the first shortfall with your statement. Use the original date and amount for any missing transfer.'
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
        impact:
          'A same-day sale can fund a purchase. A missing deposit record alone does not block returns.',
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
        impact:
          'The sale exceeded the units held. Portfolio value and returns including cash are unavailable from this date.',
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
        impact:
          issue.kind === 'missing_price'
            ? 'PortView needs a closing price to value this holding and calculate total value and returns including cash.'
            : 'The holding uses the last available close. Returns including cash need a current price.',
        detail: (
          <p>
            {formatQuantity(issue.quantity)} {Number(issue.quantity) === 1 ? 'unit' : 'units'} in{' '}
            {currency}.{' '}
            {issue.price_date ? (
              <>Last close on {formatDate(issue.price_date)}, more than three weekdays ago.</>
            ) : (
              'No closing price on file.'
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
  const { title, impact, detail, guidance, action, secondary } = describe(issue, user)
  const { label, priority } = issueTypes[issue.kind]
  return (
    <li className="grid min-w-0 items-start gap-3 p-4 text-sm wrap-anywhere focus-within:bg-slate-50 sm:gap-x-6 sm:px-6 sm:py-5 md:grid-cols-[1fr_12rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_12rem] lg:gap-x-8">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold" aria-label={label + ' · ' + title}>
            {label}
          </h3>
          <Badge tone={priority === 'Warning' ? 'warning' : 'negative'}>{priority}</Badge>
        </div>
        <p className="font-medium">{title}</p>
        <div className="space-y-2 text-slate-700 tabular-nums">{detail}</div>
      </div>
      <div className="min-w-0 space-y-1.5 leading-relaxed md:max-lg:col-start-1">
        <p>{impact}</p>
        <p className="text-slate-600">{guidance}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 md:flex-col md:items-end md:max-lg:col-start-2 md:max-lg:row-span-2 md:max-lg:row-start-1">
        <Link
          id={'review-' + review.reviewed}
          className={HEADER_LINK + ' text-center max-sm:w-full'}
          to={action.path}
          state={{ fromQuality: review, ...action.target } satisfies ReviewLink}
        >
          {action.label} <span aria-hidden="true">→</span>
        </Link>
        {secondary && (
          <Link
            id={'secondary-' + review.reviewed}
            className={TEXT_LINK + ' py-2 text-center max-sm:min-h-11 max-sm:w-full'}
            to={secondary.path}
            state={
              {
                fromQuality: { ...review, secondary: true },
                ...secondary.target,
              } satisfies ReviewLink
            }
          >
            {secondary.label}
          </Link>
        )}
      </div>
    </li>
  )
}
