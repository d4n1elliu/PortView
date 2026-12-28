import { Link } from 'react-router'

import Alert from '../../components/ui/Alert'
import { formatDate } from '../../lib/format'
import { ACTION_BUTTON } from '../../lib/styles'
import { ROUTES } from '../../routes'
import type { CashBalance } from './api'

export type ReviewActivity = (currency: string, asOf: string, from?: string) => void

interface Props {
  totals: CashBalance
  onReview?: ReviewActivity
}

export default function CashWarnings({ totals, onReview }: Props) {
  const { currency, first_shortfall_on: shortfall, oversold } = totals
  if (!shortfall && !oversold) return null
  return (
    <Alert variant="warning">
      <div className="space-y-2">
        {shortfall && (
          <p>
            <strong>
              {currency} cash first fell below zero on {formatDate(shortfall)}.
            </strong>{' '}
            Check your statement for missing deposits on or before that date.{' '}
            {onReview && (
              <button
                type="button"
                className={ACTION_BUTTON}
                onClick={() => onReview(currency, shortfall)}
              >
                Review shortfall
              </button>
            )}
          </p>
        )}
        {oversold && (
          <p>
            <strong>Review {currency} sales that exceeded the units held.</strong> Cash includes
            only proceeds for units held.{' '}
            <Link
              className={ACTION_BUTTON}
              to={ROUTES.dataQuality}
              state={{ currency, category: 'Trades' }}
            >
              View data quality
            </Link>
          </p>
        )}
      </div>
    </Alert>
  )
}
