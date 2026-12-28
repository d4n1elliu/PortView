import { Link, useLocation, useParams } from 'react-router'

import SecurityDetails from '../features/securities/SecurityDetails'
import PageLayout from '../layouts/PageLayout'
import { TEXT_LINK } from '../lib/styles'
import { cataloguePath } from '../routes'

export default function SecurityPage() {
  const ticker = (useParams().ticker ?? '').toUpperCase()
  const catalogue = useLocation().state?.catalogue
  return (
    <PageLayout>
      {typeof catalogue?.search === 'string' && (
        <Link
          to={cataloguePath(catalogue.search)}
          state={{
            returnTicker: ticker,
            fromQuality: catalogue.fromQuality,
            fromSetup: catalogue.fromSetup,
          }}
          className={TEXT_LINK + ' inline-flex min-h-10 items-center gap-2 text-sm'}
        >
          <span aria-hidden="true">←</span>Back to catalogue
        </Link>
      )}
      <SecurityDetails key={ticker} ticker={ticker} />
    </PageLayout>
  )
}
