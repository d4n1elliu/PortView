import { Link } from 'react-router'

import { FOCUS_OUTLINE } from '../../lib/styles'
import { savedViewPath } from '../../routes'
import { PAGE_LABELS } from '../savedViews/settings'
import type { Layout } from './api'
import { pinnedViews } from './layout'

export default function PinnedViews({ layout }: { layout: Layout }) {
  const views = pinnedViews(layout.views, layout.pinned_ids)
  if (!views.length) return null

  return (
    <nav aria-label="Pinned views" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="mr-1 font-medium text-slate-600 max-sm:w-full">Pinned views</span>
      {views.map((view) => (
        <Link
          key={view.id}
          to={savedViewPath(view.page, view.id)}
          className={
            'inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium hover:border-blue-300 hover:bg-blue-50 max-sm:w-full max-sm:justify-between sm:min-h-9 ' +
            FOCUS_OUTLINE
          }
        >
          <span className="wrap-anywhere">{view.name}</span>
          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
            {PAGE_LABELS[view.page]}
          </span>
        </Link>
      ))}
    </nav>
  )
}
