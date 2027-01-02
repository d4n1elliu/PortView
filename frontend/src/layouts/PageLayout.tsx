import { lazy, useEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation, useNavigationType } from 'react-router'

import ActionIcon from '../components/ui/ActionIcon'
import LazyContent from '../components/ui/LazyContent'
import { APP_NAME, APP_TAGLINE } from '../config'
import NotificationBell from '../features/notifications/NotificationBell'
import SearchIcon from '../features/search/SearchIcon'
import { usePageTitle } from '../hooks/usePageTitle'
import { useAuth } from '../lib/auth'
import { HEADER_LINK } from '../lib/styles'
import { returnPage, ROUTES } from '../routes'
import NavBar from './NavBar'
import SiteFooter from './SiteFooter'

const GlobalSearch = lazy(() => import('../features/search/GlobalSearch'))
const PAGE_WIDTH = 'mx-auto max-w-7xl'

interface PageLayoutProps {
  title?: string
  centered?: boolean
  children: ReactNode
}

function PageLayout({ title, centered, children }: PageLayoutProps) {
  const { pathname, key, hash, state: origin } = useLocation()
  const navigation = useNavigationType()
  const { state } = useAuth()
  const signedIn = state.status === 'signedIn'
  const main = useRef<HTMLElement>(null)
  usePageTitle(title ?? (signedIn ? returnPage({ from: pathname })?.label : undefined))

  useEffect(() => {
    if (!signedIn || navigation === 'POP' || hash || document.activeElement !== document.body)
      return
    const heading = main.current?.querySelector('h1')
    if (heading) {
      heading.tabIndex = -1
      heading.focus()
    }
  }, [pathname, navigation, hash, signedIn, title])

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900">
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
      <header className="@container/header relative border-b border-slate-200 bg-white">
        <div
          className={`${PAGE_WIDTH} flex flex-wrap items-center justify-between gap-2 px-[min(1rem,5vw)] py-3 @2xl/header:gap-4 @2xl/header:px-8 lg:py-4`}
        >
          <div className="@container min-w-[5.25rem] flex-1">
            {signedIn ? (
              <Link
                className="inline-flex min-h-11 items-center gap-2 rounded-md text-lg font-semibold tracking-tight"
                to={ROUTES.dashboard}
                aria-label={APP_NAME + ' home'}
              >
                <img
                  src="/favicon.svg"
                  alt=""
                  width="30"
                  height="30"
                  className="shrink-0 @max-[7.5rem]:hidden"
                />
                {APP_NAME}
              </Link>
            ) : (
              <>
                <p className="text-lg font-semibold tracking-tight">{APP_NAME}</p>
                <p className="text-xs text-slate-600">{APP_TAGLINE}</p>
              </>
            )}
          </div>
          {signedIn && (
            <NavBar key={key} user={state.user}>
              <LazyContent
                loading={<span className="size-11 @2xl/header:w-48 @7xl/header:w-20" />}
                error={
                  <Link
                    to={ROUTES.catalogue}
                    className="grid size-11 place-items-center"
                    aria-label="Search the security catalogue"
                  >
                    <SearchIcon />
                  </Link>
                }
              >
                <GlobalSearch user={state.user} />
              </LazyContent>
              <NotificationBell />
            </NavBar>
          )}
        </div>
      </header>
      <main
        key={pathname}
        ref={main}
        id="main-content"
        tabIndex={-1}
        className={
          `${PAGE_WIDTH} w-full min-w-0 flex-1 space-y-5 px-4 py-5 focus-visible:-outline-offset-2 motion-safe:animate-page-in sm:space-y-6 sm:px-8 sm:py-7` +
          (centered ? ' flex flex-col justify-center' : '')
        }
      >
        {signedIn && origin?.fromSetup === true && (
          <Link to={ROUTES.gettingStarted} className={HEADER_LINK}>
            <ActionIcon name="left" /> Back to setup guide
          </Link>
        )}
        {signedIn && origin?.fromQuality && (
          <Link to={ROUTES.dataQuality} state={origin.fromQuality} className={HEADER_LINK}>
            <ActionIcon name="left" /> Back to data quality
          </Link>
        )}
        {title && <h1 className="text-2xl font-semibold wrap-anywhere">{title}</h1>}
        {children}
      </main>
      <SiteFooter />
    </div>
  )
}

export default PageLayout
