import { request } from './client'
import type { Page } from './types'

export type ReportFrequency = 'weekly' | 'monthly'

interface ReportPeriod {
  frequency: ReportFrequency
  date_from: string
  date_to: string
}

export interface ReportSection {
  currency: string
  opening: string | null
  closing: string | null
  holdings: string | null
  cash: string | null
  deposits: string
  withdrawals: string
  income: string
  pnl: string | null
  warnings: string[]
  highlights: string[]
  performance: string[]
  allocation: string[]
}

export interface ReportPreview extends ReportPeriod {
  latest_end: string
  sections: ReportSection[]
}

export interface ReportDelivery extends ReportPeriod {
  status: 'sent' | 'retrying' | 'failed' | 'cancelled' | 'expired' | 'empty' | 'invalid'
  attempts: number
  updated_at: string
  next_retry_at: string | null
}

interface DeliveryHistory extends Page<ReportDelivery> {
  timezone: string
}

interface DeliverySchedule {
  next_attempt_at: string
  last_sent_at: string | null
}

export interface ReportSettings {
  available: boolean
  timezone: string
  weekly: DeliverySchedule | null
  monthly: DeliverySchedule | null
}

const REPORTS = '/portfolio/reports'

export function getReportPreview(
  frequency: ReportFrequency,
  on: string | null,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ frequency })
  if (on) params.set('on', on)
  return request<ReportPreview>(REPORTS + '/preview?' + params, { signal })
}

export function getReportHistory(limit: number, offset: number, signal: AbortSignal) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  return request<DeliveryHistory>(REPORTS + '/history?' + params, { signal })
}

export function getReportSettings(signal: AbortSignal) {
  return request<ReportSettings>(REPORTS, { signal })
}

export function setReportFrequency(frequency: ReportFrequency, enabled: boolean) {
  return request<ReportSettings>(REPORTS, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ frequency, enabled }),
  })
}
