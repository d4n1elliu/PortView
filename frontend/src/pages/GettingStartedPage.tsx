import { Link } from 'react-router'

import SetupGuide from '../features/onboarding/SetupGuide'
import PageHeader from '../layouts/PageHeader'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { ROUTES } from '../routes'

function GettingStartedPage() {
  const { state } = useAuth()
  if (state.status !== 'signedIn') return null

  return (
    <PageLayout>
      <div className="mx-auto max-w-5xl space-y-5">
        <PageHeader title="Getting started">
          <Link
            className="inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium hover:bg-slate-50"
            to={ROUTES.dashboard}
          >
            Back to dashboard
          </Link>
        </PageHeader>
        <SetupGuide user={state.user} />
      </div>
    </PageLayout>
  )
}

export default GettingStartedPage
