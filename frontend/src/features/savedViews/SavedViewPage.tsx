import { useCallback, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'

import Alert from '../../components/ui/Alert'
import LoadError from '../../components/ui/LoadError'
import { useApiQuery } from '../../hooks/useApiQuery'
import PageLayout from '../../layouts/PageLayout'
import { ACTION_BUTTON, MUTED_TEXT } from '../../lib/styles'
import { ROUTES, savedViewId } from '../../routes'
import { getSavedView, type SavedView, type ViewSettings } from './api'
import { PAGE_LABELS } from './settings'

interface Props {
  page: ViewSettings['page']
  children: (view?: SavedView) => ReactNode
}

export default function SavedViewPage(props: Props) {
  const { search, key } = useLocation()
  if (!new URLSearchParams(search).has('view')) return props.children()
  return <LoadView key={key} {...props} id={savedViewId(search)} />
}

function LoadView({ id, page, children }: Props & { id: string | null }) {
  const load = useCallback(
    (signal: AbortSignal) => (id ? getSavedView(id, signal) : Promise.resolve(null)),
    [id],
  )
  const { state, reload } = useApiQuery(load)
  if (state.status === 'loaded' && state.data?.settings.page === page) return children(state.data)
  const title = PAGE_LABELS[page]
  return (
    <PageLayout title={title}>
      {state.status === 'loading' && (
        <p role="status" className={MUTED_TEXT}>
          Loading saved view…
        </p>
      )}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && (
        <Alert variant="warning">This saved view is unavailable for this page or account.</Alert>
      )}
      <Link className={ACTION_BUTTON} to={ROUTES[page]} replace>
        Open {title} without this view
      </Link>
    </PageLayout>
  )
}
