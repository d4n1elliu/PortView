import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'

import AiUsageCard from '../components/AiUsageCard'
import AccountProfile from '../features/account/AccountProfile'
import AccountSecurity from '../features/account/AccountSecurity'
import EmailPreferences from '../features/notifications/EmailPreferences'
import PageHeader from '../layouts/PageHeader'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { ACCOUNT_SECTIONS, ROUTES } from '../routes'

export default function AccountPage() {
  const { state } = useAuth()
  const { hash, key } = useLocation()
  useEffect(() => {
    if (!ACCOUNT_SECTIONS.includes(ROUTES.account + hash) || hash === '#health-alerts') return
    const section = document.getElementById(hash.slice(1))
    const main = section?.closest('main')
    if (!section || !main) return
    section.focus({ preventScroll: true })
    const align = () => section.scrollIntoView({ block: 'start' })
    align()
    // Earlier account cards expand independently. Follow the target until the user takes over.
    const observer = new ResizeObserver(align)
    observer.observe(main)
    const controller = new AbortController()
    function stop() {
      observer.disconnect()
      controller.abort()
    }
    for (const event of ['keydown', 'pointerdown', 'wheel', 'touchstart']) {
      window.addEventListener(event, stop, { signal: controller.signal, passive: true })
    }
    section.addEventListener('blur', stop, { signal: controller.signal })
    return stop
  }, [hash, key])
  if (state.status !== 'signedIn') return null
  const { user } = state

  return (
    <PageLayout>
      <PageHeader title="Account">
        <Link
          className="inline-flex min-h-10 items-center rounded-md px-2 text-sm font-medium hover:underline"
          to={ROUTES.gettingStarted}
        >
          Getting started
        </Link>
        <Link
          className="inline-flex min-h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-medium hover:bg-slate-50"
          to={ROUTES.notificationPreferences}
        >
          Notification preferences
        </Link>
      </PageHeader>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-7">
        <AccountProfile user={user} />
        <div className="min-w-0 space-y-5">
          <div className="scroll-mt-5 space-y-5 rounded-xl" id="sign-in" tabIndex={-1}>
            <AccountSecurity key={user.email} />
          </div>
          <EmailPreferences key={user.email} email={user.email} />
          {user.ai_enabled && <AiUsageCard />}
        </div>
      </div>
    </PageLayout>
  )
}
