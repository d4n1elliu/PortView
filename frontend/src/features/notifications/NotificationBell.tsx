import { lazy } from 'react'
import { Link } from 'react-router'

import LazyContent from '../../components/ui/LazyContent'
import { useHeaderDisclosure } from '../../layouts/useHeaderDisclosure'
import { ACTION_BUTTON, FOCUS_OUTLINE, MUTED_TEXT } from '../../lib/styles'
import { ROUTES } from '../../routes'
import { useNotifications } from './useNotifications'

const NotificationPreview = lazy(() => import('./NotificationPreview'))

export default function NotificationBell() {
  const notifications = useNotifications()
  const { open, setOpen, panelId, container, toggle } = useHeaderDisclosure()
  if (!notifications) return null
  const { counts, refresh } = notifications
  const unread = counts?.bell_unread ?? counts?.unread
  const muted = counts?.muted_categories?.length ?? 0
  return (
    <div ref={container} className="shrink-0 @2xl/header:relative">
      <div className="relative">
        <button
          ref={toggle}
          type="button"
          aria-label={
            unread == null
              ? 'Notifications'
              : muted
                ? `Notifications, ${unread} unread in bell, ${counts?.unread} in inbox`
                : `Notifications, ${unread} unread`
          }
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          className={`grid size-11 place-items-center rounded-full text-slate-700 hover:bg-slate-100 aria-expanded:bg-slate-100 ${FOCUS_OUTLINE}`}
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
        </button>
        {unread != null && unread > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-1 -right-0.5 min-w-5 rounded-full bg-blue-700 px-1 text-center text-xs leading-5 font-semibold text-white ring-2 ring-white"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </div>
      {open && (
        <section
          id={panelId}
          aria-label="Notifications"
          className="absolute top-full right-0 z-40 flex max-h-[calc(100dvh-6rem)] w-full flex-col overflow-hidden border-y border-slate-200 bg-white shadow-lg @2xl/header:mt-2 @2xl/header:w-96 @2xl/header:rounded-xl @2xl/header:border"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="font-semibold">Notifications</h2>
            {unread != null && (
              <span className={MUTED_TEXT}>
                {unread} unread{muted > 0 && ' in bell'}
              </span>
            )}
          </div>
          {/* Keep Tab on the notification links when Firefox adds a scroll stop. */}
          <div tabIndex={-1} className="overflow-y-auto overscroll-contain">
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
          <div className="shrink-0 border-t border-slate-200">
            {muted > 0 && (
              <p className="px-4 pt-2 text-xs text-slate-600">
                {muted} {muted === 1 ? 'category' : 'categories'} muted · {counts?.unread} unread in
                inbox
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 px-4 py-3 [&>a]:grow">
              <Link to={ROUTES.notifications} className={ACTION_BUTTON}>
                View all notifications
              </Link>
              <Link to={ROUTES.notificationPreferences} className={ACTION_BUTTON}>
                Preferences
              </Link>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
