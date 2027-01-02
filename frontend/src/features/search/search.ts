import type { Security, User } from '../../api/types'
import { can } from '../../lib/roles'
import {
  pagesFor,
  recordTradePath,
  ROUTES,
  savedViewPath,
  securityPath,
  watchlistPath,
} from '../../routes'
import type { SavedView } from '../savedViews/api'
import { PAGE_LABELS } from '../savedViews/settings'

export interface SearchResult {
  kind: 'page' | 'security' | 'action' | 'view'
  label: string
  detail: string
  path: string
}

const quickLinks = [
  {
    path: ROUTES.catalogue,
    label: 'Security catalogue',
    detail: 'Tickers, sectors and price coverage',
  },
  { path: ROUTES.reports, label: 'Portfolio reports', detail: 'Weekly and monthly summaries' },
  {
    path: ROUTES.statement,
    label: 'Portfolio statement',
    detail: 'Cash movements and broker reconciliation',
  },
  {
    path: ROUTES.healthAlerts,
    label: 'Portfolio health alerts',
    detail: 'Active and resolved issues',
  },
  {
    path: ROUTES.notificationPreferences,
    label: 'Notification preferences',
    detail: 'Bell, email and report settings',
  },
  { path: ROUTES.account, label: 'Account', detail: 'Profile, sessions and sign-in security' },
]

const otherLinks = [
  { path: ROUTES.gettingStarted, label: 'Getting started', detail: 'Portfolio setup guide' },
  { path: ROUTES.dataQuality, label: 'Data quality', detail: 'Review cash, trades and prices' },
  { path: ROUTES.notifications, label: 'Notifications', detail: 'Inbox and unread alerts' },
  { path: ROUTES.priceAlerts, label: 'Price alerts', detail: 'Watchlist target history' },
  {
    path: ROUTES.reports + '?view=history',
    label: 'Delivery history',
    detail: 'Scheduled report emails',
  },
  {
    path: ROUTES.holdings + '?closed=1',
    label: 'Closed positions',
    detail: 'Holdings you’ve sold',
  },
  {
    path: ROUTES.trades + '#audit',
    label: 'Audit history',
    detail: 'Changes to portfolio records',
  },
  {
    path: ROUTES.dashboard + '#drawdown',
    label: 'Risk and drawdown',
    detail: 'Portfolio declines and volatility',
  },
]

const keywords: Record<string, string> = {
  [ROUTES.gettingStarted]: 'onboarding welcome checklist set up',
  [ROUTES.dataQuality]:
    'fix resolve missing deposits funding shortfall oversold stale price history',
  [ROUTES.account]: 'password passkeys 2fa recovery codes security activity',
  [ROUTES.dashboard]: 'benchmark profit loss valuation',
  [ROUTES.catalogue]: 'asx shares stocks etf',
  [ROUTES.allocation]: 'rebalance scenarios',
  [ROUTES.trades]: 'transactions splits csv',
  [ROUTES.cash]: 'import csv transfers funding history',
  [ROUTES.income]: 'import csv payments history',
  [ROUTES.notificationPreferences]: 'mute pause snooze alerts',
}

const pageDetails: Record<string, string> = {
  [ROUTES.dashboard]: 'Portfolio value, performance and returns',
  [ROUTES.holdings]: 'Open positions and valuations',
  [ROUTES.watchlist]: 'Follow securities and set price targets',
  [ROUTES.allocation]: 'Targets, drift and rebalancing',
  [ROUTES.trades]: 'Buys, sells, imports and corporate actions',
  [ROUTES.income]: 'Dividends and distributions',
  [ROUTES.cash]: 'Balances, deposits and withdrawals',
  [ROUTES.assistant]: 'AI portfolio chat · Work in progress',
  [ROUTES.research]: 'Documents and research notes',
}

function pageResult(link: Omit<SearchResult, 'kind'>): SearchResult {
  return { ...link, kind: 'page' }
}

function tickerActions(ticker: string, user: User): SearchResult[] {
  const results: SearchResult[] = [
    {
      kind: 'action',
      label: 'Manage ' + ticker + ' on watchlist',
      detail: 'Review or set a price target',
      path: watchlistPath(ticker),
    },
  ]
  if (can(user, 'import_trades')) {
    results.push({
      kind: 'action',
      label: 'Record ' + ticker + ' trade',
      detail: 'Open the buy or sell form',
      path: recordTradePath(ticker),
    })
  }
  return results
}

const RESULT_LIMIT = 12

export function searchPortView(
  query: string,
  user: User,
  securities: Security[],
  views: SavedView[] = [],
) {
  const text = query
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\b([a-z0-9]+)\.ax\b/g, '$1')
  if (!text) return { results: quickLinks.map(pageResult), total: quickLinks.length }

  const terms = text.split(' ')
  const matches = (value: string) => terms.every((term) => value.includes(term))
  // Interleave ticker and page matches, with exact codes ahead of labels and descriptions.
  const hits: { rank: number; result: SearchResult }[] = []
  const pages = pagesFor(user).map(({ path, label }) => ({
    path,
    label,
    detail: pageDetails[path],
  }))
  for (const page of [...quickLinks, ...otherLinks, ...pages]) {
    const label = page.label.toLowerCase()
    if (!matches([label, page.detail, keywords[page.path]].join(' ').toLowerCase())) continue
    const rank = label === text ? 1 : label.startsWith(text) ? 3 : matches(label) ? 5 : 7
    hits.push({ rank, result: pageResult(page) })
  }

  for (const view of views) {
    const name = view.name.toLowerCase()
    const page = view.settings.page
    if (!matches(name + ' ' + page + ' saved views')) continue
    hits.push({
      rank: name === text ? 2 : name.startsWith(text) ? 4 : 6,
      result: {
        kind: 'view',
        label: view.name,
        detail: PAGE_LABELS[page] + ' · Saved view',
        path: savedViewPath(page, view.id),
      },
    })
  }

  for (const security of securities) {
    const { ticker, name, sector, asset_class, currency } = security
    const symbol = ticker.toLowerCase()
    if (!matches([ticker, name, sector, asset_class].join(' ').toLowerCase())) continue
    const rank =
      symbol === text
        ? 0
        : symbol.startsWith(text)
          ? 2
          : name.toLowerCase().startsWith(text)
            ? 4
            : 6
    hits.push({
      rank,
      result: {
        kind: 'security',
        label: ticker + ' · ' + name,
        detail: [sector, asset_class, currency].join(' · '),
        path: securityPath(ticker),
      },
    })
    if (symbol === text) {
      for (const action of tickerActions(ticker, user)) hits.push({ rank: 1, result: action })
    }
  }

  hits.sort((a, b) => a.rank - b.rank || a.result.label.localeCompare(b.result.label))
  return { results: hits.slice(0, RESULT_LIMIT).map((hit) => hit.result), total: hits.length }
}
