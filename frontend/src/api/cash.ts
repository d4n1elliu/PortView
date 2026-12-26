import { PAGE_SIZE } from '../config'
import { postJson, request } from './client'
import type { Page } from './types'

export interface CashBalance {
  currency: string
  balance: string
  deposits: string
  withdrawals: string
  trade_cash: string
  income: string
  first_shortfall_on: string | null
  oversold: boolean
}

export interface CashEntry {
  id: number
  kind: 'deposit' | 'withdrawal' | 'buy' | 'sell' | 'dividend' | 'distribution'
  currency: string
  amount: string
  balance: string
  effective_date: string
  reference: string
  recorded_by: string | null
}

interface CashPage extends Page<CashEntry> {
  currencies: string[]
  balances: CashBalance[]
  as_of: string
}

export interface CashFilters {
  currency: string
  asOf: string
  transfersOnly: boolean
}

export function getCashBalances(signal: AbortSignal) {
  return request<CashBalance[]>('/cash/balances', { signal })
}

export function listCash(filters: CashFilters, offset: number, signal: AbortSignal) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
  if (filters.currency) params.set('currency', filters.currency)
  if (filters.asOf) params.set('as_of', filters.asOf)
  if (filters.transfersOnly) params.set('transfers_only', 'true')
  return request<CashPage>('/cash?' + params, { signal })
}

export function recordTransfer(data: FormData) {
  return postJson('/cash', Object.fromEntries(data))
}

export function voidTransfer(id: number, reason: string) {
  return postJson<void>('/cash/' + id + '/void', { reason })
}
