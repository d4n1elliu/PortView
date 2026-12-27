import { lazy } from 'react'
import { Link } from 'react-router'

import LazyContent from '../../components/ui/LazyContent'
import { useHeaderDisclosure } from '../../layouts/useHeaderDisclosure'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import { useNotifications } from './useNotifications'

const NotificationPreview = lazy(() => import('./NotificationPreview'))

export default function NotificationBell() {
  const notifications = useNotifications()
  const { open, setOpen, panelId, container, toggle } = useHeaderDisclosure()
  if (!notifications) return null
  const { unread, refresh } = notifications
  return (
    <div ref={container} className="shrink-0 sm:relative">
      <button
        ref={toggle}
        type="button"
        aria-label={unread == null ? 'Notifications' : `Notifications, ${unread} unread`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={`relative grid size-11 place-items-center rounded-full text-slate-700 hover:bg-slate-100 aria-expanded:bg-slate-100 ${FOCUS_OUTLINE}`}
        onClick={() => {
          if (!open) refresh()
          setOpen(!open)
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-6"
        >
          <path d="M6 9a6 6 0 0 1 12 0c0 4 1 6 2 7v1H4v-1c1-1 2-3 2-7ZM10 20a2.25 2.25 0 0 0 4 0" />
        </svg>
        {unread != null && unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-0 -right-0.5 min-w-5 rounded-full bg-blue-700 px-1 text-xs leading-5 font-semibold text-white ring-2 ring-white"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <section
          id={panelId}
          aria-label="Notifications"
          className="absolute top-full right-0 z-40 flex max-h-[calc(100dvh-6rem)] w-full flex-col overflow-hidden border-y border-slate-200 bg-white shadow-lg sm:mt-2 sm:w-96 sm:rounded-xl sm:border"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="font-semibold">Notifications</h2>
            {unread != null && <span className={MUTED_TEXT}>{unread} unread</span>}
          </div>
          <div className="overflow-y-auto overscroll-contain">
            <LazyContent
              loading={
                <p className={MUTED_TEXT + ' p-4'} role="status">
                  Loading notifications…
                </p>
              }
              error={
                <p className={MUTED_TEXT + ' p-4'} role="alert">
                  Couldn’t load recent notifications.
                </p>
              }
            >
              <NotificationPreview />
            </LazyContent>
          </div>
          <Link
            to={ROUTES.notifications}
            className={`shrink-0 border-t border-slate-200 px-4 py-3 text-center text-sm hover:bg-slate-50 focus-visible:-outline-offset-2 ${TEXT_LINK}`}
          >
            View all notifications
          </Link>
        </section>
      )}
    </div>
  )
}
