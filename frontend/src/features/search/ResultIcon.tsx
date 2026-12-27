import { ROUTES } from '../../routes'
import type { SearchResult } from './search'

const pageIcons: Record<string, string> = {
  [ROUTES.catalogue]:
    'M4 3h12a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V3Zm0 16a2 2 0 0 1 2-2h12M8 7h6m-6 4h4',
  [ROUTES.reports]: 'M5 3h10l4 4v14H5zM14 3v5h5M9 16v-3m3 3v-6m3 6v-4',
  [ROUTES.statement]: 'M5 3h14v18H5zM8 7h8M8 11h8m-8 4h3m3 0h2',
  [ROUTES.healthAlerts]: 'M2 12h5l3-8 4 16 3-8h5',
  [ROUTES.notificationPreferences]: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zm6 10h4v4h-4z',
  [ROUTES.account]: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM5 20a7 6 0 0 1 14 0',
}

const icons = {
  view: {
    path: 'M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z',
    colour: 'bg-amber-50 text-amber-800',
  },
  security: { path: 'M3 17l6-6 4 4 8-9m-7 0h7v7', colour: 'bg-teal-50 text-teal-700' },
  action: { path: 'M5 12h14m-6-6 6 6-6 6', colour: 'bg-violet-50 text-violet-700' },
  page: { path: 'M4 4h16v16H4zM4 9h16M9 9v11', colour: 'bg-blue-50 text-blue-700' },
}

export default function ResultIcon({ result }: { result: SearchResult }) {
  const icon = icons[result.kind]
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${icon.colour}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path d={pageIcons[result.path] ?? icon.path} />
      </svg>
    </span>
  )
}
