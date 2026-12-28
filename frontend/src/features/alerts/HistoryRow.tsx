import type { ReactNode } from 'react'

import CategoryIcon from '../notifications/CategoryIcon'
import type { Category } from '../notifications/api'

interface Props {
  category: Category
  unread?: boolean
  action?: ReactNode
  children: ReactNode
}

export function UnreadIndicator({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-1 text-xs font-semibold text-blue-800">
      <span className="size-1.5 rounded-full bg-blue-600" />
      <span className={compact ? 'sr-only' : ''}>Unread</span>
    </span>
  )
}

export default function HistoryRow({ category, unread, action, children }: Props) {
  return (
    <div
      className={
        'grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-4 py-4 text-sm sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-6 ' +
        (unread ? 'bg-blue-50/40 shadow-[inset_3px_0_var(--color-blue-600)]' : '')
      }
    >
      <CategoryIcon category={category} />
      <div className="min-w-0 space-y-1.5 wrap-anywhere">{children}</div>
      {action && <div className="col-start-2 self-center sm:col-start-3">{action}</div>}
    </div>
  )
}
