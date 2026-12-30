import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { User } from '../../api/types'
import { APP_NAME } from '../../config'
import { FOCUS_OUTLINE } from '../../lib/styles'
import SearchPanel from './SearchPanel'
import SearchIcon from './SearchIcon'

function isShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.shiftKey)
    return false
  if (event.metaKey === event.ctrlKey || event.key.toLowerCase() !== 'k') return false
  if (document.querySelector('dialog[open]')) return false
  const target = event.target
  return !(
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))
  )
}

export default function GlobalSearch({ user }: { user: User }) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const shortcut = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K'
  const title = 'Search ' + APP_NAME

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isShortcut(event)) return
      event.preventDefault()
      setOpen(true)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  useLayoutEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])

  function close() {
    // Restore focus before React removes the native dialog.
    dialog.current?.close()
    setOpen(false)
  }

  return (
    <>
      <button
        type="button"
        title={title + ' (' + shortcut + ')'}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
        className={`flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full text-slate-700 hover:bg-slate-100 @2xl/header:rounded-lg @2xl/header:px-2 ${FOCUS_OUTLINE}`}
        onClick={() => setOpen(true)}
      >
        <SearchIcon />
        <span className="sr-only @2xl/header:@max-7xl/header:not-sr-only @2xl/header:@max-7xl/header:text-sm @2xl/header:@max-7xl/header:font-medium">
          {title}
        </span>{' '}
        <kbd className="hidden rounded border border-slate-300 px-1.5 py-0.5 font-sans text-xs font-medium text-slate-600 @2xl/header:inline-block">
          {shortcut}
        </kbd>
      </button>
      {open && (
        <dialog
          ref={dialog}
          aria-label={title}
          className="global-search mx-auto mt-3 max-h-[calc(100dvh-1.5rem)] w-[min(38rem,calc(100vw-1.5rem))] max-w-none flex-col overflow-hidden rounded-xl bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 open:flex sm:mt-[10dvh] sm:max-h-[80dvh]"
          onCancel={(event) => {
            event.preventDefault()
            close()
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) close()
          }}
        >
          <SearchPanel user={user} onClose={close} />
          <button
            type="button"
            aria-label="Close search"
            className={`absolute top-2 right-2 grid size-11 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 ${FOCUS_OUTLINE}`}
            onClick={close}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </dialog>
      )}
    </>
  )
}
