import { Link, useLocation, useParams } from 'react-router'

import ActionIcon from '../components/ui/ActionIcon'
import SecurityDetails from '../features/securities/SecurityDetails'
import PageLayout from '../layouts/PageLayout'
import { HEADER_LINK } from '../lib/styles'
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
          className={HEADER_LINK}
        >
          <ActionIcon name="left" />
          Back to catalogue
        </Link>
      )}
      <SecurityDetails key={ticker} ticker={ticker} />
    </PageLayout>
  )
}
