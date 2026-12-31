import { useState } from 'react'
import { Link } from 'react-router'

import ActionIcon from '../../components/ui/ActionIcon'
import { APP_NAME } from '../../config'
import { useAuth } from '../../lib/auth'
import { can } from '../../lib/roles'
import { ACTION_BUTTON, MUTED_TEXT } from '../../lib/styles'
import { ROUTES } from '../../routes'
import DismissWelcome from './DismissWelcome'

function focusNotice(node: HTMLParagraphElement | null) {
  node?.focus()
}

function WelcomeBanner({ personal, empty }: { personal: boolean; empty: boolean }) {
  const { state } = useAuth()
  const [dismissed, setDismissed] = useState(false)
  const operations = state.status === 'signedIn' && can(state.user, 'import_trades')

  if (dismissed) {
    return (
      <p
        role="status"
        className={MUTED_TEXT + ' flex flex-wrap items-center gap-2'}
        tabIndex={-1}
        ref={focusNotice}
      >
        Reopen the guide from Account or search at any time.
        <Link className={ACTION_BUTTON} to={ROUTES.gettingStarted}>
          Getting started
        </Link>
      </p>
    )
  }

  return (
    <section
      aria-labelledby="welcome-heading"
      className="@container/welcome flex flex-wrap items-center gap-4 rounded-xl border border-blue-200 bg-linear-to-r from-blue-50 via-white to-white p-4 sm:px-5"
    >
      <div className="flex min-w-0 flex-1 basis-80 items-start gap-4">
        <div
          aria-hidden="true"
          className="mt-1 hidden size-11 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-800 @lg/welcome:grid"
        >
          <svg
            viewBox="0 0 24 24"
            className="size-6"
            stroke="currentColor"
            fill="none"
            strokeWidth="1.75"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            <path d="m3 5 1.5 1.5L7 4m3 2h11M3 12l1.5 1.5L7 11m3 2h11M3 19l1.5 1.5L7 18m3 2h11" />
          </svg>
        </div>
        <div>
          <h2 className="text-base font-semibold @lg/welcome:text-lg" id="welcome-heading">
            Welcome to {APP_NAME}
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-700">
            {!operations
              ? 'See how deposits, trades and market prices shape your portfolio in three steps.'
              : empty
                ? 'Add a sample deposit, record a trade and check its price.'
                : 'Check opening deposits, add trades and verify market prices in three steps.'}
          </p>
        </div>
      </div>
      <div className="grid w-full gap-2 @lg/welcome:flex @lg/welcome:w-auto @lg/welcome:flex-wrap @lg/welcome:items-center">
        <Link
          to={ROUTES.gettingStarted}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 sm:min-h-10"
        >
          Open setup guide <ActionIcon name="right" />
        </Link>
        <DismissWelcome
          label={personal ? 'Dismiss' : 'Dismiss for this session'}
          onDismiss={() => setDismissed(true)}
        />
      </div>
    </section>
  )
}

export default WelcomeBanner
