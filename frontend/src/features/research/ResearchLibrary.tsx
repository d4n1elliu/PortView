import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'

import type { ResearchDocument } from '../../api/types'
import Alert from '../../components/ui/Alert'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import CardSort from '../../components/ui/CardSort'
import LoadError from '../../components/ui/LoadError'
import Pagination from '../../components/ui/Pagination'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { LAYOUTS } from '../../hooks/useTableLayout'
import { useAuth } from '../../lib/auth'
import { formatRange } from '../../lib/format'
import { can } from '../../lib/roles'
import { MUTED_TEXT, TEXT_LINK } from '../../lib/styles'
import { researchDocumentPath } from '../../routes'
import { FormatSummary } from './FileFormat'
import { COLUMNS, librarySearch } from './library'
import LibraryControls from './LibraryControls'
import LibraryResults from './LibraryResults'
import ResearchUpload from './ResearchUpload'
import { useLibrary } from './useLibrary'

export default function ResearchLibrary() {
  const { state: auth } = useAuth()
  const canUpload = auth.status === 'signedIn' && can(auth.user, 'upload_research')
  const [uploading, setUploading] = useState(false)
  const [uploaded, setUploaded] = useState<ResearchDocument>()
  const library = useLibrary()
  const { view, page, sort, sortBy, layout, update, state, reload, busy, invalidRange, filtered } =
    library
  const heading = useRef<HTMLHeadingElement>(null)
  const { state: origin } = useLocation()
  const returnTo = useRef(origin?.researchDocument)

  useEffect(() => {
    if (!page || !Number.isSafeInteger(returnTo.current)) return
    const match = origin?.fromMatch ? document.getElementById('match-' + returnTo.current) : null
    const target =
      match ?? document.getElementById('document-' + returnTo.current) ?? heading.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'center' })
    returnTo.current = undefined
  }, [page, origin])

  function changePage(next: number) {
    update({ page: next })
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold">Research</h1>
        {!canUpload && <Badge tone="neutral">Read only</Badge>}
        <Button
          variant="secondary"
          disabled={busy || state.status === 'loading' || invalidRange}
          aria-label="Refresh library"
          title="Refresh library"
          className="grid size-11 place-items-center px-0 sm:size-10"
          onClick={reload}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={busy ? 'size-4 motion-safe:animate-spin' : 'size-4'}
          >
            <path d="M17 2v5h-5M3 18v-5h5M17 7A7.5 7.5 0 0 0 3 8M3 13a7.5 7.5 0 0 0 14-1" />
          </svg>
        </Button>
        {canUpload && (
          <Button
            aria-haspopup="dialog"
            className="inline-flex items-center gap-2 max-sm:px-3"
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true })
              setUploaded(undefined)
              setUploading(true)
            }}
          >
            <svg
              aria-hidden="true"
              className="size-4"
              fill="none"
              viewBox="0 0 20 20"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10 13V2m-5 5 5-5 5 5M3 12v5h14v-5" />
            </svg>
            <span>
              Upload<span className="max-sm:sr-only"> research</span>
            </span>
          </Button>
        )}
      </div>
      {uploaded && (
        <Alert variant="success">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 wrap-anywhere">
              Uploaded{' '}
              <Link
                state={{ librarySearch: librarySearch(view) }}
                to={researchDocumentPath(uploaded.id)}
                className={TEXT_LINK}
              >
                {uploaded.title}
              </Link>
              .
            </p>
            <button
              type="button"
              className="rounded font-medium underline underline-offset-4"
              onClick={() => setUploaded(undefined)}
            >
              Dismiss
            </button>
          </div>
        </Alert>
      )}
      {page && page.tickers.length > 0 && (
        <FormatSummary
          counts={page.formats}
          value={view.format}
          onChange={(format) => update({ format })}
        />
      )}
      <section
        aria-labelledby="library-heading"
        aria-busy={busy || state.status === 'loading'}
        className="min-w-0 overflow-clip rounded-xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]"
      >
        <div className="space-y-3 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
            <div className="mr-auto flex flex-wrap items-center gap-x-3 gap-y-1 max-sm:flex-col max-sm:items-start">
              <h2
                ref={heading}
                tabIndex={-1}
                id="library-heading"
                className="scroll-mt-5 text-lg font-semibold"
              >
                Library
              </h2>
              <span role="status" className="text-xs tabular-nums text-slate-600">
                {busy
                  ? 'Updating…'
                  : page &&
                    page.items.length > 0 &&
                    formatRange(page.offset, page.items.length, page.total)}
              </span>
            </div>
            {layout === 'Cards' && (
              <div className="hidden text-sm text-slate-700 sm:block sm:[&_label]:flex-row sm:[&_label]:items-center sm:[&_label]:gap-2">
                <CardSort columns={COLUMNS} sort={sort} onSort={sortBy} />
              </div>
            )}
            <ViewSwitch
              label="Library layout"
              options={LAYOUTS}
              value={layout}
              onChange={(layout) => update({ layout, page: view.page })}
            />
          </div>
          <LibraryControls library={library} />
        </div>
        {state.status === 'loading' && (
          <p role="status" className={MUTED_TEXT + ' px-4 pb-5 sm:px-6'}>
            Loading research…
          </p>
        )}
        {state.status === 'error' && (
          <LoadError className="px-4 pb-5 sm:px-6" message={state.message} onRetry={reload} />
        )}
        {page && (
          <>
            {page.items.length ? (
              <LibraryResults page={page} library={library} />
            ) : (
              <div className="space-y-2 border-t border-slate-200 px-4 py-10 text-center">
                {page.total > 0 ? (
                  <Button variant="secondary" onClick={() => changePage(1)}>
                    Show first page
                  </Button>
                ) : filtered ? (
                  <>
                    <h3 className="font-semibold">No documents match these filters.</h3>
                    <p className={MUTED_TEXT}>Try another search or clear the filters.</p>
                  </>
                ) : (
                  <>
                    <h3 className="font-semibold">No research has been uploaded yet.</h3>
                    <p className={MUTED_TEXT}>
                      {canUpload
                        ? 'Upload a PDF, Markdown or text file to start the library.'
                        : 'Documents will appear here when your team uploads research.'}
                    </p>
                  </>
                )}
              </div>
            )}
            <div inert={busy}>
              <Pagination
                offset={page.offset}
                pageSize={page.limit}
                total={page.total}
                onChange={(offset) => changePage(offset / page.limit + 1)}
              />
            </div>
          </>
        )}
      </section>
      {uploading && canUpload && (
        <ResearchUpload
          initialTicker={view.ticker}
          onClose={() => setUploading(false)}
          onUploaded={(item) => {
            setUploaded(item)
            reload()
          }}
        />
      )}
    </>
  )
}
