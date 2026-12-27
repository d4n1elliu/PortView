import { useLayoutEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import ReviewDialog from '../../components/ReviewDialog'
import Alert from '../../components/ui/Alert'
import Checkbox from '../../components/ui/Checkbox'
import { FOCUS_OUTLINE, MUTED_TEXT, TEXT_INPUT, TEXT_LINK } from '../../lib/styles'
import { PAGE_LABELS } from '../savedViews/settings'
import { getLayout, saveLayout, type Layout } from './api'
import { chartNames, defaultCharts, move, pinnedViews, sameOrder } from './layout'

const ICON_BUTTON =
  'grid size-11 shrink-0 place-items-center rounded-md text-slate-700 hover:bg-slate-100 sm:size-9 ' +
  FOCUS_OUTLINE

interface MoveProps {
  name: string
  index: number
  count: number
  onMove: (step: -1 | 1) => void
}

function MoveButtons({ name, index, count, onMove }: MoveProps) {
  return (
    <div className="flex shrink-0">
      {([-1, 1] as const).map((step) => {
        const label = 'Move ' + name + (step === -1 ? ' up' : ' down')
        const blocked = index + step < 0 || index + step >= count
        return (
          <button
            key={step}
            type="button"
            aria-label={label}
            title={label}
            aria-disabled={blocked}
            className={
              ICON_BUTTON + ' aria-disabled:text-slate-300 aria-disabled:hover:bg-transparent'
            }
            onClick={() => {
              if (!blocked) onMove(step)
            }}
          >
            <svg
              aria-hidden="true"
              className={step === 1 ? 'size-4 rotate-180' : 'size-4'}
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
            >
              <path d="M10 16V4m-6 6 6-6 6 6" />
            </svg>
          </button>
        )
      })}
    </div>
  )
}

interface Props {
  layout: Layout
  onApply: (layout: Layout) => void
  onClose: () => void
}

export default function LayoutEditor({ layout, onApply, onClose }: Props) {
  const [charts, setCharts] = useState(layout.charts)
  const [pins, setPins] = useState(layout.pinned_ids)
  const [notice, setNotice] = useState('')
  const [conflict, setConflict] = useState('')
  const picker = useRef<HTMLSelectElement>(null)
  const lastUnpin = useRef<HTMLButtonElement>(null)
  const focusPins = useRef(false)
  const hidden = defaultCharts.filter((key) => !charts.includes(key))
  const pinned = pinnedViews(layout.views, pins)
  const available = layout.views.filter((view) => !pins.includes(view.id))
  const unchanged = sameOrder(layout.charts, charts) && sameOrder(layout.pinned_ids, pins)

  useLayoutEffect(() => {
    if (!focusPins.current) return
    focusPins.current = false
    const control = picker.current ?? lastUnpin.current
    control?.focus()
    control?.scrollIntoView({ block: 'nearest' })
  }, [pins])

  if (conflict) {
    return (
      <ReviewDialog
        key="conflict"
        title="Dashboard changed"
        reason={false}
        action="Reload latest"
        onClose={onClose}
        onSave={async () => onApply(await getLayout())}
      >
        <Alert variant="warning">{conflict}</Alert>
        <p>Your changes were not saved. Reloading will discard this draft.</p>
      </ReviewDialog>
    )
  }

  return (
    <ReviewDialog
      title="Customise dashboard"
      fixedActions
      action="Save changes"
      reason={false}
      saveDisabled={unchanged}
      onClose={onClose}
      onSave={async () => {
        try {
          onApply(await saveLayout({ revision: layout.revision, charts, pinned_ids: pins }))
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) setConflict(error.message)
          throw error
        }
      }}
    >
      <p className={MUTED_TEXT}>
        Choose what you see on all your devices. Portfolio health, balances and warnings stay
        visible.
      </p>
      <section aria-label="Charts" className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">Charts</h3>
          <span className={MUTED_TEXT}>
            {charts.length} of {defaultCharts.length} selected
          </span>
        </div>
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {[...charts, ...hidden].map((key, index) => {
            const name = chartNames[key]
            const visible = index < charts.length
            return (
              <li
                key={key}
                className="flex items-center justify-between gap-2 py-1 pr-1 pl-3 sm:pl-0"
              >
                <Checkbox
                  label={name}
                  checked={visible}
                  onChange={(checked) => {
                    setCharts(checked ? [...charts, key] : charts.filter((id) => id !== key))
                    setNotice(checked ? name + ' added to the end.' : name + ' hidden.')
                  }}
                />
                {visible && (
                  <MoveButtons
                    name={name}
                    index={index}
                    count={charts.length}
                    onMove={(step) => {
                      setCharts(move(charts, index, step))
                      setNotice(name + ' moved to position ' + (index + step + 1) + '.')
                    }}
                  />
                )}
              </li>
            )
          })}
        </ul>
        <p className={MUTED_TEXT}>Charts appear when there is enough data to show them.</p>
      </section>
      <section aria-label="Pinned views" className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">Pinned views</h3>
          <span className={MUTED_TEXT}>
            {pins.length} of {layout.pin_limit} pinned
          </span>
        </div>
        {pinned.length > 0 && (
          <ol className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {pinned.map((view, index) => (
              <li key={view.id} className="flex items-center gap-1 py-1 pr-1 pl-3">
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <span className="font-medium">{view.name}</span>
                  <span className="block text-xs text-slate-600">{PAGE_LABELS[view.page]}</span>
                </div>
                <MoveButtons
                  name={'pinned view ' + view.name}
                  index={index}
                  count={pins.length}
                  onMove={(step) => {
                    setPins(move(pins, index, step))
                    setNotice(view.name + ' moved to position ' + (index + step + 1) + '.')
                  }}
                />
                <button
                  ref={index === pinned.length - 1 ? lastUnpin : undefined}
                  type="button"
                  aria-label={'Unpin ' + view.name}
                  title={'Unpin ' + view.name}
                  className={ICON_BUTTON}
                  onClick={() => {
                    focusPins.current = true
                    setPins(pins.filter((id) => id !== view.id))
                    setNotice(view.name + ' unpinned.')
                  }}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    className="size-4"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="m5 5 10 10M5 15 15 5" />
                  </svg>
                </button>
              </li>
            ))}
          </ol>
        )}
        {layout.views.length === 0 ? (
          <p className={MUTED_TEXT}>Save a view in Holdings or Trades to pin it here.</p>
        ) : pins.length >= layout.pin_limit ? (
          <p className={MUTED_TEXT}>Unpin a view to make room for another.</p>
        ) : (
          available.length > 0 && (
            <select
              ref={picker}
              className={TEXT_INPUT + ' max-w-full ' + FOCUS_OUTLINE}
              aria-label="Pin a saved view"
              value=""
              onChange={(event) => {
                const view = available.find((item) => item.id === event.target.value)
                if (view) {
                  focusPins.current = true
                  setPins([...pins, view.id])
                  setNotice(view.name + ' pinned.')
                }
              }}
            >
              <option value="">Pin a saved view…</option>
              {available.map((view) => (
                <option key={view.id} value={view.id}>
                  {view.name} · {PAGE_LABELS[view.page]}
                </option>
              ))}
            </select>
          )
        )}
      </section>
      <div className="flex flex-wrap items-center gap-x-3 text-sm text-slate-600">
        <button
          type="button"
          className={'min-h-11 ' + TEXT_LINK + ' ' + FOCUS_OUTLINE}
          onClick={() => {
            setCharts(defaultCharts)
            setPins([])
            setNotice('All charts selected and all views unpinned. Save changes to apply.')
          }}
        >
          Restore defaults
        </button>
        <span>Show all charts in their original order and unpin all views.</span>
      </div>
      <p className="sr-only" role="status">
        {notice}
      </p>
    </ReviewDialog>
  )
}
