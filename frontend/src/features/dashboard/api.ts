import { request, requestNoContent } from '../../api/client'
import type { components } from '../../api/generated/schema'

type Schema = components['schemas']
export type ChartId = Schema['DashboardChart']
export type Layout = Schema['DashboardLayoutRead']
export type LayoutUpdate = Schema['DashboardLayoutUpdate']

const PATH = '/dashboard/layout'

export function getLayout(signal?: AbortSignal) {
  return request<Layout>(PATH, { signal })
}

export function dismissWelcome(signal: AbortSignal) {
  return requestNoContent('/dashboard/welcome/dismiss', { method: 'POST', signal })
}

export function saveLayout(update: LayoutUpdate) {
  return request<Layout>(PATH, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  })
}
