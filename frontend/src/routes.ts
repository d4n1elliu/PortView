import type { ReportFrequency } from './api/reports'
import type { StatementFilters } from './api/statement'
import { librarySearch, readLibrary } from './features/research/library'
import { catalogueSearch, readCatalogue } from './features/securities/catalogue'
import { chunkAnchor, chunkPositionIn } from './lib/research'

export const ROUTES = {
  account: '/account',
  allocation: '/allocation',
  assistant: '/assistant',
  cash: '/cash',
  createAccount: '/create-account',
  dashboard: '/dashboard',
  dataQuality: '/portfolio/data-quality',
  demo: '/demo',
  disclaimer: '/disclaimer',
  forgotPassword: '/forgot-password',
  gettingStarted: '/getting-started',
  healthAlerts: '/portfolio/alerts',
  holdings: '/holdings',
  income: '/income',
  landing: '/',
  login: '/login',
  notifications: '/notifications',
  notificationPreferences: '/notifications/preferences',
  privacy: '/privacy',
  reports: '/reports',
  research: '/research',
  researchDocument: '/research/:id',
  resetPassword: '/reset-password',
  catalogue: '/securities',
  security: '/securities/:ticker',
  statement: '/statement',
  terms: '/terms',
  trades: '/trades',
  watchlist: '/watchlist',
  priceAlerts: '/watchlist/alerts',
} as const

export const LEGAL_PAGES = [
  { path: ROUTES.privacy, label: 'Privacy Policy' },
  { path: ROUTES.terms, label: 'Terms of Use' },
  { path: ROUTES.disclaimer, label: 'Disclaimer' },
] as const

interface Page {
  path: string
  label: string
  needsAi?: boolean
}

const PAGES: Page[] = [
  { path: ROUTES.dashboard, label: 'Dashboard' },
  { path: ROUTES.holdings, label: 'Holdings' },
  { path: ROUTES.watchlist, label: 'Watchlist' },
  { path: ROUTES.allocation, label: 'Allocation' },
  { path: ROUTES.trades, label: 'Trades' },
  { path: ROUTES.income, label: 'Income' },
  { path: ROUTES.cash, label: 'Cash' },
  { path: ROUTES.assistant, label: 'Assistant', needsAi: true },
  { path: ROUTES.research, label: 'Research', needsAi: true },
]

export function pagesFor(user: { ai_enabled: boolean }): Page[] {
  return PAGES.filter((page) => user.ai_enabled || !page.needsAi)
}

export const HOME = ROUTES.dashboard
export const HEALTH_SETTINGS = ROUTES.account + '#health-alerts'
export const PRICE_ALERT_SETTINGS = ROUTES.account + '#price-alert-emails'
export const SECURITY_ACTIVITY = ROUTES.account + '#security-activity'

export const REPORT_SETTINGS = ROUTES.account + '#report-emails'
export const SIGN_IN_SETTINGS = ROUTES.account + '#sign-in'
export const PASSWORD_SETTINGS = ROUTES.account + '#change-password'
export const ACCOUNT_SECTIONS = [
  HEALTH_SETTINGS,
  PRICE_ALERT_SETTINGS,
  SECURITY_ACTIVITY,
  REPORT_SETTINGS,
  SIGN_IN_SETTINGS,
  PASSWORD_SETTINGS,
]

export function statementFilters(params: URLSearchParams): StatementFilters | undefined {
  const date_from = params.get('date_from') ?? ''
  const date_to = params.get('date_to') ?? ''
  const currency = params.get('currency') ?? ''
  const date = /^\d{4}-\d{2}-\d{2}$/
  if (!date.test(date_from) || !date.test(date_to) || !/^[A-Z]{3}$/.test(currency)) return undefined
  return { date_from, date_to, currency }
}

export function statementPath({ date_from, date_to, currency }: StatementFilters) {
  return ROUTES.statement + '?' + new URLSearchParams({ date_from, date_to, currency })
}

export function reportPath(frequency: ReportFrequency, on?: string) {
  const params = new URLSearchParams({ frequency })
  if (on) params.set('on', on)
  return ROUTES.reports + '?' + params
}

export function securityPath(ticker: string): string {
  return ROUTES.security.replace(':ticker', encodeURIComponent(ticker))
}

export function cataloguePath(search?: unknown) {
  return (
    ROUTES.catalogue + (typeof search === 'string' ? catalogueSearch(readCatalogue(search)) : '')
  )
}

export function watchlistPath(ticker: string): string {
  return ROUTES.watchlist + '?ticker=' + encodeURIComponent(ticker)
}

export function recordTradePath(ticker: string): string {
  return ROUTES.trades + '?record=' + encodeURIComponent(ticker)
}

export function savedViewId(search: string) {
  const id = new URLSearchParams(search).get('view')
  return id && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ? id : null
}

export function savedViewPath(page: 'holdings' | 'trades', id: string) {
  return ROUTES[page] + '?view=' + encodeURIComponent(id)
}

export function researchDocumentPath(id: number, chunkPosition?: number): string {
  const path = ROUTES.researchDocument.replace(':id', String(id))
  return chunkPosition === undefined ? path : `${path}#${chunkAnchor(chunkPosition)}`
}

export function researchPath(search?: unknown) {
  return ROUTES.research + (typeof search === 'string' ? librarySearch(readLibrary(search)) : '')
}

export interface LoginState {
  from: string
  search?: string
  hash?: string
}

/** Restrict sign-in redirects to known pages. */
export function returnPage(state: unknown): Page | undefined {
  const { from, search, hash } = (state as Partial<LoginState> | null) ?? {}
  if (from === ROUTES.research) return { path: researchPath(search), label: 'Research' }
  if (typeof from === 'string' && /^\/research\/[1-9]\d{0,9}$/.test(from)) {
    const passage = typeof hash === 'string' ? chunkPositionIn(hash) : null
    return { path: passage ? from + '#' + chunkAnchor(passage) : from, label: 'Research document' }
  }
  if (from === ROUTES.holdings || from === ROUTES.trades) {
    const id = typeof search === 'string' && savedViewId(search)
    if (id) {
      const page = from === ROUTES.holdings ? 'holdings' : 'trades'
      return { path: savedViewPath(page, id), label: page === 'holdings' ? 'Holdings' : 'Trades' }
    }
  }
  if (from === ROUTES.reports) {
    const params = new URLSearchParams(typeof search === 'string' ? search : '')
    const on = params.get('on') ?? ''
    const frequency = params.get('frequency') === 'monthly' ? 'monthly' : 'weekly'
    const path =
      params.get('view') === 'history'
        ? ROUTES.reports + '?view=history'
        : reportPath(frequency, /^\d{4}-\d{2}-\d{2}$/.test(on) ? on : undefined)
    return { path, label: 'Portfolio reports' }
  }
  if (from === ROUTES.account) {
    const path = ACCOUNT_SECTIONS.find((link) => typeof hash === 'string' && link === from + hash)
    return { path: path ?? ROUTES.account, label: 'Account' }
  }
  if (from === ROUTES.dataQuality) return { path: ROUTES.dataQuality, label: 'Data quality' }
  if (from === ROUTES.gettingStarted)
    return { path: ROUTES.gettingStarted, label: 'Getting started' }
  if (from === ROUTES.notifications) return { path: ROUTES.notifications, label: 'Notifications' }
  if (from === ROUTES.notificationPreferences)
    return { path: ROUTES.notificationPreferences, label: 'Notification preferences' }
  if (from === ROUTES.catalogue) {
    return { path: cataloguePath(search), label: 'Security catalogue' }
  }
  const ticker = typeof from === 'string' && /^\/securities\/([a-z0-9]{1,12})$/i.exec(from)?.[1]
  if (ticker) return { path: securityPath(ticker.toUpperCase()), label: ticker.toUpperCase() }
  if (from === ROUTES.statement) {
    const filters = statementFilters(new URLSearchParams(typeof search === 'string' ? search : ''))
    return {
      path: filters ? statementPath(filters) : ROUTES.statement,
      label: 'Portfolio statement',
    }
  }
  if (from === ROUTES.healthAlerts)
    return { path: ROUTES.healthAlerts, label: 'Portfolio health alerts' }
  if (from === ROUTES.priceAlerts) {
    return { path: search === '?unread=1' ? from + search : from, label: 'Price alerts' }
  }
  return PAGES.find((page) => page.path === from)
}
