import { useCallback } from 'react'
import { Link, useLocation, useParams } from 'react-router'

import { getResearchDocument } from '../api/research'
import LoadError from '../components/ui/LoadError'
import ResearchDocumentView from '../features/research/ResearchDocumentView'
import { useApiQuery } from '../hooks/useApiQuery'
import PageLayout from '../layouts/PageLayout'
import { chunkPositionIn } from '../lib/research'
import { MUTED_TEXT, TEXT_LINK } from '../lib/styles'
import { researchPath } from '../routes'

export default function ResearchDocumentPage() {
  const { id = '' } = useParams()
  const { hash, state: origin } = useLocation()
  const loadDocument = useCallback(
    (signal: AbortSignal) =>
      /^[1-9]\d{0,9}$/.test(id) ? getResearchDocument(id, signal) : Promise.resolve(null),
    [id],
  )
  const { state, reload } = useApiQuery(loadDocument)
  const document = state.status === 'loaded' ? state.data : null

  return (
    <PageLayout>
      <div className="space-y-3">
        <Link
          to={researchPath(origin?.librarySearch)}
          state={
            typeof origin?.librarySearch === 'string'
              ? { researchDocument: Number(id), fromMatch: origin.fromMatch }
              : undefined
          }
          className="inline-flex min-h-10 items-center gap-2 rounded text-sm"
        >
          <span aria-hidden="true">←</span>
          <span className={TEXT_LINK}>Back to library</span>
        </Link>
        <h1 className="text-2xl font-semibold wrap-anywhere">
          {document?.title ?? 'Research document'}
        </h1>
      </div>
      {state.status === 'loading' && (
        <p role="status" className={MUTED_TEXT}>
          Loading the document…
        </p>
      )}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && document === null && (
        <p role="status" className={MUTED_TEXT}>
          This document could not be found.
        </p>
      )}
      {document && (
        <ResearchDocumentView
          key={document.id}
          document={document}
          highlightedPosition={chunkPositionIn(hash)}
        />
      )}
    </PageLayout>
  )
}
