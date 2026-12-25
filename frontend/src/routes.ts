// The address of each page, so links and routes use the same values.

import { chunkAnchor } from './lib/research'

export const ROUTES = {
  account: '/account',
  assistant: '/assistant',
  dashboard: '/dashboard',
  forgotPassword: '/forgot-password',
  holdings: '/holdings',
  login: '/login',
  research: '/research',
  researchDocument: '/research/:id',
  resetPassword: '/reset-password',
  security: '/securities/:ticker',
  trades: '/trades',
} as const

interface Page {
  path: string
  label: string
  needsAi?: boolean
}

export const PAGES: Page[] = [
  { path: ROUTES.dashboard, label: 'Dashboard' },
  { path: ROUTES.holdings, label: 'Holdings' },
  { path: ROUTES.trades, label: 'Trades' },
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

/** Only a page of this app is accepted, so the value can never send someone to another site. */
export function returnPage(state: unknown) {
  const from = (state as Partial<LoginState> | null)?.from
  return PAGES.find((page) => page.path === from)
}
