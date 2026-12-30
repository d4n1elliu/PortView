import { postJson, postNoContent, request } from '../../api/client'
import type { paths } from '../../api/generated/schema'
import { PAGE_SIZE } from '../../config'
import type { SortBy } from '../../lib/sorting'

type Income = paths['/income']
type Analytics = paths['/income/analytics']['get']

export type IncomePage = Income['get']['responses'][200]['content']['application/json']
export type Payment = Income['post']['responses'][201]['content']['application/json']
export type PaymentSort = NonNullable<NonNullable<Income['get']['parameters']['query']>['sort']>
export interface PaymentFilters {
  ticker: string
  year: string
  kind: Payment['kind'] | ''
  currency: string
}
export type IncomeReport = Analytics['responses'][200]['content']['application/json']
export type IncomeComparison = IncomeReport['currencies'][number]
export type IncomeMonth = IncomeComparison['months'][number]
export type SectorIncome = IncomeComparison['sectors'][number]
export type HoldingIncome = IncomeComparison['holdings'][number]

function incomeFilters(ticker: string, year: string) {
  const params = new URLSearchParams()
  if (ticker) params.set('ticker', ticker)
  if (year) params.set('year', year)
  return params
}

export function listIncome(
  { ticker, year, kind, currency }: PaymentFilters,
  sort: SortBy<PaymentSort>,
  offset: number,
  signal: AbortSignal,
) {
  const params = incomeFilters(ticker, year)
  params.set('limit', String(PAGE_SIZE))
  params.set('offset', String(offset))
  if (kind) params.set('kind', kind)
  if (currency) params.set('currency', currency)
  params.set('sort', sort.key)
  params.set('order', sort.direction === 'ascending' ? 'asc' : 'desc')
  return request<IncomePage>('/income?' + params, { signal })
}

export function getIncomeAnalytics(ticker: string, year: string, signal: AbortSignal) {
  const filters = incomeFilters(ticker, year).toString()
  return request<IncomeReport>('/income/analytics' + (filters ? '?' + filters : ''), { signal })
}

export function recordPayment(data: FormData) {
  return postJson<Payment>('/income', Object.fromEntries(data))
}

export function voidPayment(id: number, reason: string) {
  return postNoContent('/income/' + id + '/void', { reason })
}
