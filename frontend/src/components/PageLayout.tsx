import type { ReactNode } from 'react'
import { useLocation } from 'react-router'

import { APP_DISCLAIMER, APP_NAME, APP_TAGLINE } from '../config'
import AccountStatus from './AccountStatus'
import NavBar from './NavBar'

/** The header and the page content share one width, so they line up. */
const PAGE_WIDTH = 'mx-auto max-w-7xl'

interface PageLayoutProps {
  title?: string
  children: ReactNode
}

/** The frame every page shares: app name, navigation, width and page heading. */
function PageLayout({ title, children }: PageLayoutProps) {
  const { pathname } = useLocation()

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div
          className={`${PAGE_WIDTH} flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-8`}
        >
          <div>
            <p className="font-semibold">{APP_NAME}</p>
            <p className="text-balance text-xs text-slate-500">{APP_TAGLINE}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <NavBar />
            <AccountStatus />
          </div>
        </div>
      </header>
      {/* The key replays the fade-in on each new page. */}
      <main
        key={pathname}
        className={`${PAGE_WIDTH} w-full flex-1 space-y-6 px-4 py-8 motion-safe:animate-page-in sm:px-8`}
      >
        {title && <h1 className="text-2xl font-semibold">{title}</h1>}
        {children}
      </main>
      <footer className="px-4 pb-4 text-center text-xs text-slate-500">{APP_DISCLAIMER}</footer>
    </div>
  )
}

export default PageLayout
