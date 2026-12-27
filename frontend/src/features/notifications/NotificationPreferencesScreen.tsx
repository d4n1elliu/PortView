import { lazy, useState } from 'react'
import { Link } from 'react-router'

import LazyContent from '../../components/ui/LazyContent'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import BellPreferences from './BellPreferences'

const EmailPreferences = lazy(() => import('./EmailPreferences'))

export default function NotificationPreferencesScreen({ email }: { email: string }) {
  const [opened, setOpened] = useState(false)
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Notification preferences</h1>
        <Link className={TEXT_LINK + ' text-sm'} to={ROUTES.notifications}>
          Back to notifications
        </Link>
      </div>
      <BellPreferences />
      <details
        className="group rounded-lg border border-slate-200 bg-white"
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
          <div className="space-y-4 border-t border-slate-200 bg-slate-50 p-3 sm:p-5">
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
    </>
  )
}
