import { postJson, request } from './client'
import type { Page } from './types'
import { PAGE_SIZE } from '../config'

export interface Payment {
  id: number
  ticker: string
  kind: 'dividend' | 'distribution'
  paid_on: string
  amount: string
  currency: string
  recorded_by: string
}

interface IncomeAmounts {
  dividends: string
  distributions: string
  total: string
}

interface IncomeTotals extends IncomeAmounts {
  currency: string
}

export interface IncomePage extends Page<Payment> {
  years: number[]
  totals: IncomeTotals[]
}

export interface IncomeMonth extends IncomeAmounts {
  month: number
  previous_total: string
}

export interface SectorIncome {
  sector: string
  total: string
  share: string
}

export interface HoldingIncome extends SectorIncome {
  ticker: string
  trailing_income: string
  yield_on_cost: string | null
  yield_status: 'available' | 'traded' | 'closed' | 'incomplete'
}

export interface IncomeComparison extends IncomeTotals {
  previous_total: string
  change: string
  change_fraction: string | null
  months: IncomeMonth[]
  holdings: HoldingIncome[]
  sectors: SectorIncome[]
}

export interface IncomeReport {
  years: number[]
  as_of: string
  previous_as_of: string
  currencies: IncomeComparison[]
}

function incomeFilters(ticker: string, year: string) {
  const params = new URLSearchParams()
  if (ticker) params.set('ticker', ticker)
  if (year) params.set('year', year)
  return params
}

export function listIncome(ticker: string, year: string, offset: number, signal: AbortSignal) {
  const params = incomeFilters(ticker, year)
  params.set('limit', String(PAGE_SIZE))
  params.set('offset', String(offset))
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
  return postJson<void>('/income/' + id + '/void', { reason })
}
