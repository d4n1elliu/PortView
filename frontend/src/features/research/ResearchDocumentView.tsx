import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

import type { ResearchDocumentDetail } from '../../api/types'
import TickerLink from '../../components/TickerLink'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import SearchInput from '../../components/ui/SearchInput'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { formatCount, formatDate, formatDateTime } from '../../lib/format'
import { chunkAnchor } from '../../lib/research'
import { MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import { FileIcon } from './FileFormat'
import PassageLink from './PassageLink'
import PassageText from './PassageText'

interface Props {
  document: ResearchDocumentDetail
  highlightedPosition: number | null
}

function DocumentDetails({ item }: { item: ResearchDocumentDetail }) {
  return (
    <section
      aria-label="Document details"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-900/[0.03] sm:p-5"
    >
      <div className="flex items-center gap-3">
        <FileIcon file={item.file_name} />
        <div className="min-w-0 text-sm font-medium wrap-anywhere">
          <h2 className="mb-0.5 text-xs text-slate-600">Source file</h2>
          <p>{item.file_name}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 text-sm wrap-anywhere sm:grid-cols-4 lg:grid-cols-2 [&_dt]:mb-1 [&_dt]:text-xs [&_dt]:text-slate-600">
        <div>
          <dt>Security</dt>
          <dd className="text-blue-800">
            <TickerLink ticker={item.ticker} />
          </dd>
        </div>
        <div>
          <dt>Document date</dt>
          <dd>
            <time dateTime={item.document_date}>{formatDate(item.document_date)}</time>
          </dd>
        </div>
        <div>
          <dt>Uploaded by</dt>
          <dd>{item.uploaded_by}</dd>
        </div>
        <div>
          <dt>Uploaded</dt>
          <dd className="text-balance">
            <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time>
          </dd>
        </div>
      </dl>
    </section>
  )
}

export default function ResearchDocumentView({ document, highlightedPosition }: Props) {
  const { chunks } = document
  const { state, hash } = useLocation()
  const navigate = useNavigate()
  const highlighted = useRef<HTMLLIElement>(null)
  const [mode, setMode] = useState<'Read' | 'Source'>('Read')
  const markdown = document.file_name.toLowerCase().endsWith('.md')
  const [search, setSearch] = useState('')
  const term = search.trim().toLowerCase()
  const shown = term ? chunks.filter((chunk) => chunk.text.toLowerCase().includes(term)) : chunks
  const selected = shown.find((chunk) => chunk.position === highlightedPosition)
  const missing =
    highlightedPosition !== null && !chunks.some((chunk) => chunk.position === highlightedPosition)

  function focusPassage() {
    highlighted.current?.focus({ preventScroll: true })
    highlighted.current?.scrollIntoView?.({ block: 'start' })
  }
  useEffect(focusPassage, [highlightedPosition])

  function jump(position: number) {
    const target = '#' + chunkAnchor(position)
    if (hash === target) focusPassage()
    else navigate({ hash: target }, { state, replace: true })
  }

  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-6">
      <div className="min-w-0 space-y-4 lg:[@media(min-height:36rem)]:sticky lg:top-5 lg:col-start-2 lg:row-start-1">
        <DocumentDetails item={document} />
        {chunks.length > 0 && (
          <section
            aria-label="Reading controls"
            className="grid min-w-0 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm sm:grid-cols-2 sm:p-5 lg:grid-cols-1"
          >
            <label className="flex min-w-0 flex-col gap-1 font-medium [&_input]:w-full [&_input]:font-normal">
              Find in document
              <SearchInput
                label="Find in document"
                value={search}
                placeholder="Word or phrase"
                onChange={(value) => setSearch(value.slice(0, 200))}
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1 font-medium">
              Jump to passage
              <select
                className={TEXT_INPUT + ' font-normal'}
                value={selected?.position ?? ''}
                disabled={!shown.length}
                onChange={(event) => jump(Number(event.target.value))}
              >
                <option value="" disabled>
                  Choose a passage
                </option>
                {shown.map((chunk) => (
                  <option key={chunk.id} value={chunk.position}>
                    Passage {chunk.position}
                  </option>
                ))}
              </select>
            </label>
            {term && (
              <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-full">
                <p role="status" className={MUTED_TEXT}>
                  {shown.length} of {formatCount(chunks.length, 'passage', 'passages')}
                </p>
                <Button variant="secondary" onClick={() => setSearch('')}>
                  Clear search
                </Button>
              </div>
            )}
          </section>
        )}
      </div>
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] lg:col-start-1 lg:row-start-1">
        <div className="space-y-2 p-4 sm:px-7 sm:py-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold">Document text</h2>
            <span className={MUTED_TEXT}>{formatCount(chunks.length, 'passage', 'passages')}</span>
            {markdown && chunks.length > 0 && (
              <div className="sm:ml-auto">
                <ViewSwitch
                  label="Markdown display"
                  options={['Read', 'Source'] as const}
                  value={mode}
                  onChange={setMode}
                />
              </div>
            )}
          </div>
          {chunks.length > 1 && (
            <p className={MUTED_TEXT}>Passages can overlap to keep the surrounding context.</p>
          )}
          {missing && (
            <Alert variant="warning">
              This passage could not be found. You can still read the document.
            </Alert>
          )}
          {chunks.length === 0 && (
            <p className={MUTED_TEXT}>This document has no text to show yet.</p>
          )}
          {term && !shown.length && <p className={MUTED_TEXT}>No passages match this search.</p>}
        </div>
        {shown.length > 0 && (
          <ol aria-label="Passages" className="divide-y divide-slate-200 border-t border-slate-200">
            {shown.map((chunk, index) => {
              const current = chunk === selected
              return (
                <li
                  key={chunk.id}
                  id={chunkAnchor(chunk.position)}
                  ref={current ? highlighted : undefined}
                  tabIndex={-1}
                  aria-current={current || undefined}
                  className={
                    'scroll-mt-5 space-y-3 px-4 pt-3 pb-5 focus-visible:-outline-offset-2 sm:px-7 sm:pb-7 ' +
                    (current ? 'bg-blue-50/70 shadow-[inset_3px_0_0_var(--color-blue-700)]' : '')
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <Link
                      to={'#' + chunkAnchor(chunk.position)}
                      replace
                      state={state}
                      className={TEXT_LINK + ' inline-flex min-h-10 items-center rounded'}
                    >
                      Passage {chunk.position}
                    </Link>
                    <PassageLink id={document.id} position={chunk.position} />
                  </div>
                  <PassageText
                    text={chunk.text}
                    nextText={shown[index + 1]?.text}
                    term={term}
                    markdown={markdown && mode === 'Read'}
                  />
                </li>
              )
            })}
          </ol>
        )}
      </section>
    </div>
  )
}
