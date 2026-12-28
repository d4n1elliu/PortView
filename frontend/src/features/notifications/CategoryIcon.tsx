import type { Category } from './api'

type Icon = Category | 'inbox'

const icons: Record<Icon, { colour: string; path: string }> = {
  inbox: {
    colour: 'bg-slate-100 text-slate-700',
    path: 'M3 14 6 4h12l3 10v6H3z M3 14h5l2 3h4l2-3h5',
  },
  health: {
    colour: 'bg-teal-50 text-teal-700',
    path: 'M2 12h5l3-8 4 16 3-8h5',
  },
  watchlist: {
    colour: 'bg-blue-50 text-blue-700',
    path: 'M3 17l6-6 4 4 8-9m-7 0h7v7',
  },
  reports: {
    colour: 'bg-violet-50 text-violet-700',
    path: 'M5 3h10l4 4v14H5z M14 3v5h5M9 12h6m-6 4h4',
  },
  security: {
    colour: 'bg-amber-50 text-amber-800',
    path: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8.5 11.5l2.5 2.5 5-5',
  },
}

export default function CategoryIcon({ category }: { category: Icon }) {
  const icon = icons[category]
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-full ${icon.colour}`}>
      <svg
        aria-hidden="true"
        className="size-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d={icon.path} />
      </svg>
    </span>
  )
}
