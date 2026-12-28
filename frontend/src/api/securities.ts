import { postJson, request } from './client'
import type { Security, SecurityHistory } from './types'

export interface CatalogueEntry extends Security {
  revision: number
  archived_at: string | null
  price_date: string | null
  price_status: 'current' | 'stale' | 'missing'
  benchmark: boolean
}

export type CatalogueAction =
  { type: 'add' } | { type: 'edit' | 'archive' | 'restore'; row: CatalogueEntry }

export function listCatalogue(signal: AbortSignal) {
  return request<CatalogueEntry[]>('/securities/catalogue', { signal })
}

export function saveSecurity(action: CatalogueAction, data: FormData) {
  const fields = Object.fromEntries(data)
  if (action.type === 'add') return postJson<Security>('/securities', fields)
  return postJson<Security>(`/securities/${encodeURIComponent(action.row.ticker)}/${action.type}`, {
    ...fields,
    revision: action.row.revision,
  })
}

export function listSecurities(signal?: AbortSignal): Promise<Security[]> {
  return request<Security[]>('/securities', { signal })
}

export function getSecurityHistory(ticker: string, signal: AbortSignal) {
  return request<SecurityHistory>(`/securities/${encodeURIComponent(ticker)}/history`, { signal })
}
