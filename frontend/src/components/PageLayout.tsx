import type { ReactNode } from 'react'
import { useLocation } from 'react-router'

import { APP_DISCLAIMER, APP_NAME, APP_TAGLINE } from '../config'
import { useAuth } from '../lib/auth'
import NavBar from './NavBar'

/** The header and the page content share one width, so they line up. */
const PAGE_WIDTH = 'mx-auto max-w-7xl'

interface PageLayoutProps {
  title?: string
  children: ReactNode
}

/** The frame every page shares: app name, navigation, width and page heading. */
function PageLayout({ title, children }: PageLayoutProps) {
  const { pathname, key } = useLocation()
  const { state } = useAuth()
  const signedIn = state.status === 'signedIn'

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="relative border-b border-slate-200 bg-white">
        <div
          className={`${PAGE_WIDTH} flex items-center justify-between gap-4 px-4 py-3 sm:px-8 lg:gap-6 lg:py-4`}
        >
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-lg font-semibold sm:text-base">
              <img src="/favicon.svg" alt="" className="size-7 sm:hidden" />
              {APP_NAME}
            </p>
            <p
              className={`text-balance text-xs text-slate-500 ${signedIn ? 'hidden sm:block' : ''}`}
            >
              {APP_TAGLINE}
            </p>
          </div>
          {/* Reset the mobile menu on navigation, including a link to the current page. */}
          {signedIn && <NavBar key={key} user={state.user} />}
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
