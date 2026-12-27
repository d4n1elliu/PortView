import { request } from '../../api/client'
import type { components } from '../../api/generated/schema'

export type QualityReport = components['schemas']['DataQualityReport']
export type QualityIssue = QualityReport['issues'][number]

export function getDataQuality(signal: AbortSignal) {
  return request<QualityReport>('/portfolio/data-quality', { signal })
}
