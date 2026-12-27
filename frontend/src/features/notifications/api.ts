import { postJson, request } from '../../api/client'
import type { components } from '../../api/generated/schema'

export type NotificationPage = components['schemas']['NotificationPage']
export type NotificationItem = NotificationPage['items'][number]
export type Category = NotificationItem['event']['category']

export function getUnreadCount(signal: AbortSignal) {
  return request<components['schemas']['UnreadCount']>('/notifications/unread', { signal })
}

export function getNotifications(
  category: Category | '',
  unreadOnly: boolean,
  limit: number,
  offset: number,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (category) params.set('category', category)
  if (unreadOnly) params.set('unread_only', 'true')
  return request<NotificationPage>('/notifications?' + params, { signal })
}

export function setNotificationRead(id: string, isRead: boolean) {
  return request<void>('/notifications/' + encodeURIComponent(id), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_read: isRead } satisfies components['schemas']['ReadChange']),
  })
}

export function markAllRead(category: Category | '', through: string) {
  return postJson<void>('/notifications/read-all', {
    category: category || null,
    through,
  } satisfies components['schemas']['MarkAllRead'])
}
