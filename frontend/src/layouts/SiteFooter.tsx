import { NavLink } from 'react-router'

import { APP_DISCLAIMER, APP_NAME } from '../config'
import { useToday } from '../hooks/useToday'
import { LEGAL_PAGES } from '../routes'

export default function SiteFooter({ newTab = false }: { newTab?: boolean }) {
  const year = useToday().slice(0, 4)

  return (
    <footer className="border-t border-slate-200 bg-white text-xs text-slate-600">
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-2 px-3 py-4 text-center sm:px-8 lg:flex-row lg:justify-between lg:gap-6 lg:text-left">
        <p className="text-balance leading-5">
          <span className="block font-semibold text-slate-800 sm:mr-3 sm:inline">
            © {year} {APP_NAME}
          </span>
          {APP_DISCLAIMER}
        </p>
        <nav aria-label="Legal" className="flex flex-wrap justify-center gap-1 print:hidden">
          {LEGAL_PAGES.map(({ path, label }) => (
            <NavLink
              key={path}
              to={path}
              end
              target={newTab ? '_blank' : undefined}
              title={newTab ? 'Opens in a new tab' : undefined}
              rel={newTab ? 'noopener noreferrer' : undefined}
              className="inline-flex min-h-11 items-center justify-center rounded-lg px-2 font-medium text-slate-700 hover:bg-slate-100 aria-[current=page]:bg-blue-50 aria-[current=page]:text-blue-900 sm:px-3 sm:text-sm"
            >
              {label}
              {newTab && <span className="sr-only"> (opens in a new tab)</span>}
            </NavLink>
          ))}
        </nav>
      </div>
    </footer>
  )
}
