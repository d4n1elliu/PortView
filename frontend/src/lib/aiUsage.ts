import type { AiUsage } from '../api/types'
import { formatQuantity } from './format'

export function aiUsageDetails(usage: AiUsage) {
  return [
    {
      label: 'Requests in the last hour',
      value: usedOf(usage.requests_used, usage.requests_limit),
    },
    {
      label: 'Tokens in the last day',
      value: usedOf(usage.tokens_used, usage.tokens_limit),
    },
  ]
}

function usedOf(used: number, limit: number): string {
  return `${formatQuantity(used)} of ${formatQuantity(limit)}`
}
