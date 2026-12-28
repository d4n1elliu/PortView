import { lazy, useState } from 'react'
import { Link } from 'react-router'

import LazyContent from '../../components/ui/LazyContent'
import PageHeader from '../../layouts/PageHeader'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import BellPreferences from './BellPreferences'

const EmailPreferences = lazy(() => import('./EmailPreferences'))

export default function NotificationPreferencesScreen({ email }: { email: string }) {
  const [opened, setOpened] = useState(false)
  return (
    <>
      <PageHeader title="Notification preferences">
        <Link
          className="inline-flex min-h-10 items-center gap-2 rounded-md px-2 text-sm font-medium hover:underline"
          to={ROUTES.account}
        >
          Account
        </Link>
        <Link
          className="inline-flex min-h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-medium hover:bg-slate-50"
          to={ROUTES.notifications}
        >
          Back to notifications
        </Link>
      </PageHeader>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_23rem]">
        <BellPreferences />
        <aside aria-label="Notification channels" className="space-y-5 min-w-0">
          <div className="rounded-xl bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 p-5 text-sm text-slate-200 sm:p-6">
            <h2 className="text-lg font-semibold text-white">Where alerts appear</h2>
            <dl className="mt-4 divide-y divide-white/20">
              <div className="pb-3">
                <dt className="font-medium text-teal-200">Bell</dt>
                <dd className="mt-1">Pause or mute categories to change your unread count.</dd>
              </div>
              <div className="py-3">
                <dt className="font-medium text-teal-200">Inbox</dt>
                <dd className="mt-1">
                  You can still read paused and muted alerts in Notifications.
                </dd>
              </div>
              <div className="pt-3">
                <dt className="font-medium text-teal-200">Email</dt>
                <dd className="mt-1 wrap-anywhere">Manage delivery to {email} separately.</dd>
              </div>
            </dl>
          </div>
        </aside>
        <details
          className="group min-w-0 rounded-xl border border-slate-200 bg-white lg:col-span-2"
          onToggle={(event) => {
            if (event.currentTarget.open) setOpened(true)
          }}
        >
          <summary
            className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg px-4 py-4 sm:px-6 ${FOCUS_OUTLINE}`}
          >
            <span className="space-y-1">
              <span className="block text-lg font-semibold">Email preferences</span>
              <span className={MUTED_TEXT + ' block'}>
                Manage price alert emails, health alerts and report schedules.
              </span>
            </span>
            <svg
              aria-hidden="true"
              className="size-5 shrink-0 text-slate-600 group-open:rotate-180"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>
          {opened && (
            <div className="space-y-4 rounded-b-xl border-t border-slate-200 bg-slate-50 p-2 sm:p-5">
              <LazyContent
                loading={
                  <p role="status" className={MUTED_TEXT}>
                    Loading email preferences…
                  </p>
                }
                error={
                  <p role="alert" className={MUTED_TEXT}>
                    Couldn’t load email preferences. Open{' '}
                    <Link to={ROUTES.account} className={TEXT_LINK}>
                      Account
                    </Link>{' '}
                    to try again.
                  </p>
                }
              >
                <EmailPreferences email={email} />
              </LazyContent>
            </div>
          )}
        </details>
      </div>
    </>
  )
}
