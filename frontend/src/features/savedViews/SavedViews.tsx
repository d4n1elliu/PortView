import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import Button from '../../components/ui/Button'
import LoadError from '../../components/ui/LoadError'
import TrashIcon from '../../components/ui/TrashIcon'
import { useApiQuery } from '../../hooks/useApiQuery'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import { ROUTES, savedViewPath } from '../../routes'
import { deleteView, listSavedViews, saveView, type SavedView, type ViewSettings } from './api'
import { describeView, filterProblem, isModified, PAGE_LABELS } from './settings'

interface Props {
  active?: SavedView
  current: ViewSettings
}

function Bookmark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z" />
    </svg>
  )
}

export default function SavedViews({ active, current }: Props) {
  const [open, setOpen] = useState(false)
  const changed = active && isModified(current, active.settings)
  return (
    <div className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1">
      {active && (
        <>
          <span className="inline-flex min-w-0 items-center gap-2 rounded-md bg-blue-50 px-2 py-1 font-medium text-blue-900">
            <Bookmark />
            <span className="wrap-anywhere">{active.name}</span>
          </span>
          {changed && (
            <>
              <span role="status">Modified</span>
              <Link className={TEXT_LINK} to={savedViewPath(current.page, active.id)} replace>
                Reset
              </Link>
            </>
          )}
          <Link className={TEXT_LINK} to={ROUTES[current.page]}>
            Exit view
          </Link>
        </>
      )}
      <Button
        variant="secondary"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 px-3 text-slate-800"
      >
        <Bookmark /> Saved views
      </Button>
      {open && <ViewsDialog active={active} current={current} onClose={() => setOpen(false)} />}
    </div>
  )
}

type Step =
  { mode: 'list' } | { mode: 'save'; original?: SavedView } | { mode: 'delete'; view: SavedView }

function ViewsDialog({ active, current, onClose }: Props & { onClose: () => void }) {
  const navigate = useNavigate()
  const { state, reload } = useApiQuery(listSavedViews)
  const [step, setStep] = useState<Step>({ mode: 'list' })
  if (step.mode === 'delete') {
    const view = step.view
    return (
      <ReviewDialog
        key="delete"
        title="Delete saved view?"
        action="Delete view"
        reason={false}
        onClose={onClose}
        onSave={async () => {
          await deleteView(view)
          if (active?.id === view.id) navigate(ROUTES[current.page], { replace: true })
        }}
      >
        <p className="wrap-anywhere">
          Delete <strong>{view.name}</strong> from your account on all devices? Your holdings and
          trades will stay unchanged.
        </p>
      </ReviewDialog>
    )
  }

  if (step.mode === 'save') {
    const { original } = step
    return (
      <ReviewDialog
        key="save"
        title={original ? 'Update saved view' : 'Save new view'}
        reason={false}
        action={original ? 'Save changes' : 'Save view'}
        onClose={onClose}
        onSave={async (data) => {
          const name = String(data.get('name') ?? '').trim()
          if (!name) throw new Error('Enter a view name.')
          const saved = await saveView(name, current, original)
          navigate(savedViewPath(current.page, saved.id), { replace: Boolean(original) })
        }}
      >
        <label className="block font-medium">
          View name
          <input
            name="name"
            className={TEXT_INPUT + ' mt-1'}
            required
            maxLength={60}
            defaultValue={original?.name}
            autoComplete="off"
          />
        </label>
        <CurrentView current={current} />
        <p className={MUTED_TEXT}>
          {original
            ? 'Saving replaces the name and view settings on all your devices.'
            : 'Only you can open this view. It will use the latest available data for the selected dates.'}
        </p>
      </ReviewDialog>
    )
  }

  const listing = state.status === 'loaded' ? state.data : null
  const latest = active && listing?.items.find((view) => view.id === active.id)
  const stale = active && latest?.revision !== active.revision
  const problem = filterProblem(current)

  return (
    <ReviewDialog title="Saved views" onClose={onClose}>
      {state.status === 'loading' && <p role="status">Loading saved views…</p>}
      {state.status === 'error' && <LoadError message={state.message} onRetry={reload} />}
      {listing && !listing.can_manage && (
        <p>
          Saved views are available on personal accounts. You can still filter and sort positions or
          trades.
        </p>
      )}
      {listing?.can_manage && (
        <>
          <CurrentView current={current} />
          {problem && <Alert variant="warning">{problem}</Alert>}
          {stale && (
            <Alert variant="warning">
              {latest
                ? 'This view changed elsewhere. Open the latest version below or save your settings under a new name.'
                : 'This view was deleted elsewhere. You can still save your settings as a new view.'}
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {active && !stale && (
              <Button
                disabled={!!problem}
                onClick={() => setStep({ mode: 'save', original: active })}
              >
                Update view
              </Button>
            )}
            <Button
              variant={active && !stale ? 'secondary' : 'primary'}
              disabled={!!problem || listing.items.length >= listing.limit}
              onClick={() => setStep({ mode: 'save' })}
            >
              {active ? 'Save as new' : 'Save current view'}
            </Button>
            <span className={MUTED_TEXT}>
              {listing.items.length} of {listing.limit} saved
            </span>
          </div>
          {listing.items.length >= listing.limit && (
            <p>Delete a saved view to make room for another.</p>
          )}
          {listing.items.length ? (
            <ul
              aria-label="Your saved views"
              className="divide-y divide-slate-200 border-t border-slate-200"
            >
              {listing.items.map((view) => (
                <li key={view.id} className="flex items-center gap-2 py-2">
                  <Link
                    to={savedViewPath(view.settings.page, view.id)}
                    className={'min-w-0 flex-1 rounded-md p-2 hover:bg-slate-50 ' + FOCUS_OUTLINE}
                  >
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold wrap-anywhere">
                        <span className="sr-only">Open </span>
                        {view.name}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                        {PAGE_LABELS[view.settings.page]}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs wrap-anywhere text-slate-600">
                      {describeView(view.settings)}
                    </span>
                  </Link>
                  <button
                    type="button"
                    className={
                      'grid size-11 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-red-50 hover:text-red-700 ' +
                      FOCUS_OUTLINE
                    }
                    aria-label={'Delete ' + view.name}
                    onClick={() => setStep({ mode: 'delete', view })}
                  >
                    <TrashIcon />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={MUTED_TEXT}>
              Save your first view to reopen these filters and sort order from any device.
            </p>
          )}
        </>
      )}
    </ReviewDialog>
  )
}

function CurrentView({ current }: { current: ViewSettings }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
      <p className="font-semibold">{PAGE_LABELS[current.page]}</p>
      <p className={'mt-1 wrap-anywhere ' + MUTED_TEXT}>{describeView(current)}</p>
    </div>
  )
}
