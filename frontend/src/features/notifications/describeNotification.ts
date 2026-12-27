import { formatCurrency, formatDate } from '../../lib/format'
import { reportOutcomes } from '../../lib/reportOutcomes'
import { reportPath, ROUTES, SECURITY_ACTIVITY, securityPath } from '../../routes'
import { describeSecurityEvent } from '../account/securityEvent'
import { describeHealthAlert } from '../health/issues'
import type { Category, NotificationItem } from './api'

export const categoryLabels: Record<Category, string> = {
  health: 'Portfolio health',
  watchlist: 'Watchlist',
  reports: 'Reports',
  security: 'Account security',
}

interface Summary {
  title: string
  detail: string
  path: string
  action: string
  status?: string
}

export function describeNotification(event: NotificationItem['event']): Summary {
  switch (event.category) {
    case 'health': {
      const issue = describeHealthAlert(event.details)
      if (event.resolved_on) {
        return {
          ...issue,
          status: 'Resolved ' + formatDate(event.resolved_on),
          path: ROUTES.healthAlerts,
          action: 'View health history',
        }
      }
      return {
        ...issue,
        status: event.awaiting_data ? 'Awaiting data' : 'Active · ' + issue.severity,
      }
    }
    case 'watchlist': {
      const direction = event.direction === 'at_or_above' ? 'at or above' : 'at or below'
      const price = (value: string) => formatCurrency(value, event.currency, 6)
      return {
        title: event.ticker + ' reached your price target',
        detail: `On ${formatDate(event.price_date)}, ${event.ticker} closed at ${price(event.close)} ${event.currency}, ${direction} your ${price(event.target_price)} target.`,
        path: securityPath(event.ticker),
        action: 'View ' + event.ticker,
      }
    }
    case 'reports': {
      const frequency = event.frequency === 'weekly' ? 'Weekly' : 'Monthly'
      const sent = event.status === 'sent'
      return {
        title: frequency + ' report · ' + reportOutcomes[event.status].label,
        detail: formatDate(event.date_from) + ' – ' + formatDate(event.date_to),
        path: sent ? reportPath(event.frequency, event.date_to) : ROUTES.reports + '?view=history',
        action: sent ? 'View report' : 'Review delivery history',
      }
    }
    case 'security': {
      const summary = describeSecurityEvent(event)
      return {
        ...summary,
        title: event.new_browser
          ? 'Sign-in from a new browser'
          : event.kind === 'signed_in' && event.method === 'recovery_code'
            ? 'Signed in with a recovery code'
            : summary.title,
        path: SECURITY_ACTIVITY,
        action: 'Review security activity',
      }
    }
  }
}
