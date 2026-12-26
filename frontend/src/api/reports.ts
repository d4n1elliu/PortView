import { request } from './client'

export type ReportFrequency = 'weekly' | 'monthly'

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
