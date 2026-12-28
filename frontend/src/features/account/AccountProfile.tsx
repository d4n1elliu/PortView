import { Link } from 'react-router'

import type { User } from '../../api/types'
import { ROLE_LABELS, allowedActions } from '../../lib/roles'
import { SUMMARY_BACKGROUND } from '../../lib/styles'
import {
  PASSWORD_SETTINGS,
  PRICE_ALERT_SETTINGS,
  REPORT_SETTINGS,
  SIGN_IN_SETTINGS,
} from '../../routes'

const sections = [
  [SIGN_IN_SETTINGS, 'Sign-in & sessions', 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM9 11l2 2 4-4'],
  [
    PASSWORD_SETTINGS,
    'Password',
    'M6 10h12a1 1 0 0 1 1 1v9H5v-9a1 1 0 0 1 1-1ZM8 10V7a4 4 0 0 1 8 0v3M12 14v2',
  ],
  [PRICE_ALERT_SETTINGS, 'Email alerts', 'M3 5h18v14H3zM3 6l9 7 9-7'],
  [REPORT_SETTINGS, 'Report schedules', 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h3m2 0h3'],
] as const

export default function AccountProfile({ user }: { user: User }) {
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toUpperCase()
  return (
    <aside
      aria-label="Your details"
      className="min-w-0 space-y-4 lg:sticky lg:top-5 lg:self-start lg:max-h-[calc(100dvh-2.5rem)] lg:overflow-y-auto lg:rounded-xl"
    >
      <div className={SUMMARY_BACKGROUND + ' rounded-xl p-5 text-sm text-slate-200 sm:p-6'}>
        <div className="flex items-center gap-3 lg:flex-col lg:items-start">
          <div
            aria-hidden="true"
            className="grid size-12 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 text-lg font-semibold text-white"
          >
            {initials}
          </div>
          <div className="min-w-0 space-y-1 wrap-anywhere">
            <h2 className="text-lg font-semibold leading-tight text-white">{user.name}</h2>
            <p>{user.email}</p>
            <p className="pt-1 text-xs font-medium tracking-wide text-teal-200">
              {ROLE_LABELS[user.role]}
            </p>
          </div>
        </div>
        <details className="mt-4 border-t border-white/20 pt-2">
          <summary className="cursor-pointer rounded-sm py-2 font-medium text-white focus-visible:outline-white">
            Your permissions
          </summary>
          <p className="leading-relaxed">{allowedActions(user)}</p>
        </details>
      </div>
      <nav
        aria-label="Account sections"
        className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1.5 sm:grid-cols-4 lg:grid-cols-1"
      >
        {sections.map(([to, label, path]) => (
          <Link
            key={to}
            to={to}
            className="flex min-h-11 items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950 max-[25rem]:text-xs sm:px-3"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-[18px] shrink-0 text-slate-600"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={path} />
            </svg>
            {label}
          </Link>
        ))}
      </nav>
    </aside>
  )
}
