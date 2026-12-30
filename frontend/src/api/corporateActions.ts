import { postJson, postNoContent, request } from './client'
import type { Page } from './types'

const path = '/corporate-actions'

export interface SplitInput {
  ticker: string
  effective_date: string
  new_units: number
  old_units: number
  legacy_adjusted_from: string | null
}

export interface Split extends SplitInput {
  id: number
  recorded_by: string
  created_at: string
  reversed_at: string | null
  reversed_by: string | null
  reversal_reason: string | null
}

export interface SplitPreview {
  currency: string
  units_before: string
  units_after: string
  average_cost_before: string | null
  average_cost_after: string | null
  cost_basis: string
  legacy_prices: number
  review: string
}

export function listSplits(ticker: string | undefined, offset: number, signal: AbortSignal) {
  const params = new URLSearchParams({ limit: '5', offset: String(offset) })
  if (ticker) params.set('ticker', ticker)
  return request<Page<Split>>(path + '?' + params, { signal })
}

export function previewSplit(input: SplitInput) {
  return postJson<SplitPreview>(path + '/preview', input)
}

export function recordSplit(input: SplitInput, review: string) {
  return postJson<Split>(path, { ...input, review })
}

export function reverseSplit(id: number, reason: string) {
  return postNoContent(path + '/' + id + '/reverse', { reason })
}
