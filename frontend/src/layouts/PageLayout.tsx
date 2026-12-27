import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigationType } from 'react-router'

import { APP_DISCLAIMER, APP_NAME, APP_TAGLINE } from '../config'
import NotificationBell from '../features/notifications/NotificationBell'
import { useAuth } from '../lib/auth'
import NavBar from './NavBar'

const PAGE_WIDTH = 'mx-auto max-w-7xl'

interface PageLayoutProps {
  title?: string
  children: ReactNode
}

function PageLayout({ title, children }: PageLayoutProps) {
  const { pathname, key, hash } = useLocation()
  const navigation = useNavigationType()
  const { state } = useAuth()
  const signedIn = state.status === 'signedIn'
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!signedIn || navigation === 'POP' || hash || document.activeElement !== document.body)
      return
    const heading = main.current?.querySelector('h1')
    if (heading) {
      heading.tabIndex = -1
      heading.focus()
    }
  }, [pathname, navigation, hash, signedIn])

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {signedIn && (
        <a
          href="#main-content"
          className="absolute top-3 left-4 z-50 -translate-y-[calc(100%+1rem)] rounded-md bg-slate-900 px-4 py-3 text-sm font-medium text-white focus:translate-y-0 print:hidden"
          onClick={(event) => {
            event.preventDefault()
            main.current?.focus()
          }}
        >
          Skip to main content
        </a>
      )}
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
          {signedIn && (
            <div key={key} className="flex shrink-0 items-center gap-2 print:hidden">
              <NavBar user={state.user} />
              <NotificationBell />
            </div>
          )}
        </div>
      </header>
      <main
        key={pathname}
        ref={main}
        id="main-content"
        tabIndex={-1}
        className={`${PAGE_WIDTH} w-full min-w-0 flex-1 space-y-6 px-4 py-6 focus-visible:-outline-offset-2 motion-safe:animate-page-in sm:px-8 sm:py-8`}
      >
        {title && <h1 className="text-2xl font-semibold wrap-anywhere">{title}</h1>}
        {children}
      </main>
      <footer className="px-4 pb-4 text-center text-xs text-slate-500">{APP_DISCLAIMER}</footer>
    </div>
  )
}

export default PageLayout
