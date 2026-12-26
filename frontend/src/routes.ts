import { chunkAnchor } from './lib/research'

export const ROUTES = {
  account: '/account',
  allocation: '/allocation',
  assistant: '/assistant',
  cash: '/cash',
  dashboard: '/dashboard',
  forgotPassword: '/forgot-password',
  holdings: '/holdings',
  income: '/income',
  login: '/login',
  research: '/research',
  researchDocument: '/research/:id',
  resetPassword: '/reset-password',
  security: '/securities/:ticker',
  statement: '/statement',
  trades: '/trades',
  watchlist: '/watchlist',
  priceAlerts: '/watchlist/alerts',
} as const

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

export function securityPath(ticker: string): string {
  return ROUTES.security.replace(':ticker', encodeURIComponent(ticker))
}

export function researchDocumentPath(id: number, chunkPosition?: number): string {
  const path = ROUTES.researchDocument.replace(':id', String(id))
  return chunkPosition === undefined ? path : `${path}#${chunkAnchor(chunkPosition)}`
}

export interface LoginState {
  from: string
}

/** Restrict sign-in redirects to known pages. */
export function returnPage(state: unknown): Page | undefined {
  const from = (state as Partial<LoginState> | null)?.from
  if (from === ROUTES.account) return { path: ROUTES.account, label: 'Account' }
  if (from === ROUTES.statement) return { path: ROUTES.statement, label: 'Portfolio statement' }
  if (from === ROUTES.priceAlerts) return { path: ROUTES.priceAlerts, label: 'Price alerts' }
  return PAGES.find((page) => page.path === from)
}
