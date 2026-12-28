import { useCallback } from 'react'
import { Link } from 'react-router'

import { searchLibrary } from '../api/research'
import { useApiQuery } from '../hooks/useApiQuery'
import { formatCount, formatDate } from '../lib/format'
import { NAME_LINK } from '../lib/styles'
import { researchDocumentPath, researchPath } from '../routes'
import Card from './ui/Card'
import LoadState from './ui/LoadState'

function SecurityResearch({ ticker }: { ticker: string }) {
  const loadNotes = useCallback(
    (signal: AbortSignal) =>
      searchLibrary(new URLSearchParams({ ticker, limit: '5' }).toString(), signal),
    [ticker],
  )
  const { state, reload } = useApiQuery(loadNotes)
  const notes = state.status === 'loaded' ? state.data : null
  const librarySearch = new URLSearchParams({ ticker }).toString()

  return (
    <Card title="Research" aside={notes && formatCount(notes.total, 'note', 'notes')}>
      <LoadState
        state={state}
        onRetry={reload}
        loadingText="Loading research…"
        emptyText="No research has been uploaded about this security."
        isEmpty={(loaded) => loaded.total === 0}
      >
        {(loaded) => (
          <ul className="space-y-2 text-sm">
            {loaded.items.map((note) => (
              <li key={note.id} className="flex flex-wrap items-baseline justify-between gap-x-4">
                <Link
                  to={researchDocumentPath(note.id)}
                  state={{ librarySearch }}
                  className={NAME_LINK + ' wrap-anywhere'}
                >
                  {note.title}
                </Link>
                <span className="text-slate-600">{formatDate(note.document_date)}</span>
              </li>
            ))}
          </ul>
        )}
      </LoadState>
      <Link
        to={researchPath(librarySearch)}
        className="mt-3 inline-block rounded text-sm font-medium text-blue-800 underline underline-offset-4"
      >
        Browse {ticker} research
      </Link>
    </Card>
  )
}

export default SecurityResearch
