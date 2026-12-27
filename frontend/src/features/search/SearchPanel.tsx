import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'

import { listSecurities } from '../../api/securities'
import type { User } from '../../api/types'
import Button from '../../components/ui/Button'
import { APP_NAME } from '../../config'
import { useApiQuery } from '../../hooks/useApiQuery'
import { formatCount } from '../../lib/format'
import { FOCUS_OUTLINE, MUTED_TEXT } from '../../lib/styles'
import ResultIcon from './ResultIcon'
import SearchIcon from './SearchIcon'
import { searchPortView } from './search'

const KEY = 'mr-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-sans font-medium'

export default function SearchPanel({ user, onClose }: { user: User; onClose: () => void }) {
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const { state, reload } = useApiQuery(listSecurities)
  const { results, total } = useMemo(
    () => searchPortView(query, user, state.status === 'loaded' ? state.data : []),
    [query, user, state],
  )
  const index = Math.max(
    0,
    results.findIndex((item) => item.path === selected),
  )
  const active = results[index]
  const activeId = active ? listId + '-' + index : undefined
  const searching = Boolean(query.trim())
  const count =
    total > results.length
      ? `Showing ${results.length} of ${total} results`
      : formatCount(total, 'result', 'results')

  useEffect(() => {
    input.current?.focus()
  }, [])
  useLayoutEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeId, query])

  function open(path: string) {
    onClose()
    navigate(path)
  }

  function search(text: string) {
    setQuery(text)
    setSelected('')
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !active) return
    if (event.key === 'Enter') {
      event.preventDefault()
      open(active.path)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setSelected(results[(index + step + results.length) % results.length].path)
    }
  }

  function retry() {
    input.current?.focus()
    reload()
  }

  return (
    <>
      <div className="flex h-15 shrink-0 items-center gap-3 border-b border-slate-200 pr-14 pl-4 focus-within:border-blue-600 sm:pl-5">
        <SearchIcon />
        <input
          ref={input}
          role="combobox"
          aria-label="Search securities and pages"
          aria-expanded={Boolean(active)}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          aria-describedby={listId + '-help'}
          className="h-11 min-w-0 flex-1 text-base placeholder:text-slate-600 focus-visible:outline-none"
          placeholder={'Search ' + APP_NAME}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          inputMode="search"
          enterKeyHint="go"
          maxLength={120}
          value={query}
          onChange={(event) => search(event.target.value)}
          onKeyDown={handleKey}
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            className={`h-11 min-w-11 rounded-md text-sm font-medium text-blue-700 hover:underline ${FOCUS_OUTLINE}`}
            onClick={() => {
              search('')
              input.current?.focus()
            }}
          >
            Clear
          </button>
        )}
      </div>
      <p className="sr-only" id={listId + '-help'}>
        Search by ticker, name, sector or page. Use the up and down arrows to select a result and
        Enter to open it.
      </p>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-2">
        <div
          role="status"
          aria-atomic="true"
          className="flex flex-wrap justify-between gap-x-3 gap-y-1 px-2 py-2 text-xs font-medium text-slate-600 sm:px-3"
        >
          <span>{searching ? count : 'Quick links'}</span>
          {state.status === 'loading' ? (
            <span>Loading securities…</span>
          ) : (
            !searching && <span>Search by ticker, name, sector or page</span>
          )}
        </div>
        {state.status === 'error' && (
          <div className="m-2 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span role="alert">Securities couldn’t load. You can still search pages.</span>
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
          </div>
        )}
        <ul id={listId} aria-label="Search results" role="listbox" hidden={!active}>
          {results.map((result, i) => (
            <li
              key={result.path}
              id={listId + '-' + i}
              role="option"
              aria-selected={index === i}
              className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-slate-50 aria-selected:bg-blue-50 aria-selected:ring-1 aria-selected:ring-blue-200 aria-selected:ring-inset sm:px-3"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => open(result.path)}
            >
              <ResultIcon result={result} />
              <div className="min-w-0 flex-1 wrap-anywhere">
                <p className="text-sm font-semibold">{result.label}</p>
                <p className="mt-0.5 text-xs text-slate-600">{result.detail}</p>
              </div>
              <svg
                aria-hidden="true"
                className="size-4 shrink-0 text-slate-500"
                viewBox="0 0 20 20"
                stroke="currentColor"
                strokeWidth="1.7"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m7 4 6 6-6 6" />
              </svg>
            </li>
          ))}
        </ul>
        {!active && state.status !== 'loading' && (
          <div className="px-4 py-8 text-center">
            <p className="mb-1 text-sm font-semibold">
              {state.status === 'error' ? 'No matching pages' : 'No matches found'}
            </p>
            <p className={MUTED_TEXT}>Try a shorter name or a different search term.</p>
          </div>
        )}
      </div>
      <div
        aria-hidden="true"
        className="hidden shrink-0 gap-5 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-600 sm:flex"
      >
        <span>
          <kbd className={KEY}>↑ ↓</kbd> Select
        </span>
        <span>
          <kbd className={KEY}>Enter</kbd> Open
        </span>
        <span>
          <kbd className={KEY}>Esc</kbd> Close
        </span>
      </div>
    </>
  )
}
