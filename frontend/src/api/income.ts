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

interface IncomePage extends Page<Payment> {
  years: number[]
  totals: { currency: string; dividends: string; distributions: string; total: string }[]
}

export function listIncome(ticker: string, year: string, offset: number, signal: AbortSignal) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
  if (ticker) params.set('ticker', ticker)
  if (year) params.set('year', year)
  return request<IncomePage>('/income?' + params, { signal })
}

export function recordPayment(data: FormData) {
  return postJson<Payment>('/income', Object.fromEntries(data))
}

export function voidPayment(id: number, reason: string) {
  return postJson<void>('/income/' + id + '/void', { reason })
}
