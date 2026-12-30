import { postNoContent, request, requestNoContent } from '../../api/client'
import type { components } from '../../api/generated/schema'

export type NotificationPage = components['schemas']['NotificationPage']
export type NotificationItem = NotificationPage['items'][number]
export type Category = NotificationItem['event']['category']
export type UnreadCount = components['schemas']['UnreadCount']
export type NotificationPreferences = components['schemas']['NotificationPreferences']
export type BellMute = components['schemas']['BellMute']
export type BellCategory = BellMute['category']
export type BellAction = components['schemas']['NotificationPreferenceChange']['changes'][string]
export type BellChanges = Partial<Record<BellCategory, BellAction>>

const PREFERENCES = '/notifications/preferences'

export function getPreferences(signal: AbortSignal) {
  return request<NotificationPreferences>(PREFERENCES, { signal })
}

export function savePreferences(changes: BellChanges) {
  return request<NotificationPreferences>(PREFERENCES, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      changes,
    } satisfies components['schemas']['NotificationPreferenceChange']),
  })
}

export function getUnreadCount(signal: AbortSignal) {
  return request<UnreadCount>('/notifications/unread', { signal })
}

export interface NotificationFilters {
  limit: number
  offset?: number
  category?: Category | ''
  since?: string
  unreadOnly?: boolean
  bellOnly?: boolean
}

export function getNotifications(
  { limit, offset = 0, category, since, unreadOnly, bellOnly }: NotificationFilters,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (category) params.set('category', category)
  if (since) params.set('since', since)
  if (unreadOnly) params.set('unread_only', 'true')
  if (bellOnly) params.set('bell_only', 'true')
  return request<NotificationPage>('/notifications?' + params, { signal })
}

export function setNotificationRead(id: string, isRead: boolean) {
  return requestNoContent('/notifications/' + encodeURIComponent(id), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_read: isRead } satisfies components['schemas']['ReadChange']),
  })
}

export function markAllRead(category: Category | '', through: string, since?: string) {
  return postNoContent('/notifications/read-all', {
    category: category || null,
    through,
    since,
  } satisfies components['schemas']['MarkAllRead'])
}
