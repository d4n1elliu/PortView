import { Link } from 'react-router'

import SetupGuide from '../features/onboarding/SetupGuide'
import PageLayout from '../layouts/PageLayout'
import { useAuth } from '../lib/auth'
import { TEXT_LINK } from '../lib/styles'
import { ROUTES } from '../routes'

function GettingStartedPage() {
  const { state } = useAuth()
  if (state.status !== 'signedIn') return null

  return (
    <PageLayout>
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">Getting started</h1>
          <Link className={TEXT_LINK + ' text-sm'} to={ROUTES.dashboard}>
            Back to dashboard
          </Link>
        </div>
        <SetupGuide user={state.user} />
      </div>
    </PageLayout>
  )
}

export default GettingStartedPage
