import { useLayoutEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'

import ActionIcon from '../components/ui/ActionIcon'
import { APP_NAME } from '../config'
import { documents, type LegalPath } from '../features/legal/documents'
import { usePageTitle } from '../hooks/usePageTitle'
import SiteFooter from '../layouts/SiteFooter'
import { formatDate } from '../lib/format'
import { ACTION_BUTTON, HEADER_LINK, SUMMARY_BACKGROUND } from '../lib/styles'
import { ROUTES } from '../routes'

export default function LegalPage({ path }: { path: LegalPath }) {
  const { title, updated, summary, sections } = documents[path]
  const location = useLocation()
  const heading = useRef<HTMLHeadingElement>(null)
  usePageTitle(title)

  useLayoutEffect(() => {
    const section = sections.find(({ id }) => '#' + id === location.hash)
    const target = section ? document.getElementById(section.id) : heading.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.()
  }, [sections, location])

  const sectionLinks = sections.map(({ id, heading }) => (
    <Link
      key={id}
      to={'#' + id}
      aria-current={location.hash === '#' + id ? 'location' : undefined}
      className="flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 aria-[current=location]:bg-blue-100 aria-[current=location]:text-blue-900"
    >
      {heading}
    </Link>
  ))

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900 print:bg-white">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-8">
          <div className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <img src="/favicon.svg" alt="" width="30" height="30" />
            {APP_NAME}
          </div>
          <Link to={ROUTES.landing} className={HEADER_LINK + ' print:hidden'}>
            <ActionIcon name="left" /> Back to PortView
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-5 wrap-anywhere sm:px-8 sm:py-8 print:space-y-0 print:p-0 print:text-[11pt]">
        <div
          className={
            SUMMARY_BACKGROUND +
            ' rounded-2xl p-6 text-white sm:p-8 print:bg-none print:px-0 print:py-4 print:text-black'
          }
        >
          <h1
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-40 text-2xl font-semibold focus:outline-none sm:text-3xl"
          >
            {title}
          </h1>
          <p className="mt-3 max-w-prose leading-relaxed">{summary}</p>
          <p className="mt-4 text-sm text-slate-300 print:text-black">
            Last updated <time dateTime={updated}>{formatDate(updated)}</time>
          </p>
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] print:block">
          <nav aria-label="On this page" className="lg:sticky lg:top-6 print:hidden">
            <details
              key={path}
              className="rounded-xl border border-slate-200 bg-white px-4 py-1 lg:hidden"
            >
              <summary className="text-sm font-semibold">On this page</summary>
              {sectionLinks}
            </details>
            <div className="hidden lg:block">
              <p className="mb-2 px-3 text-sm font-semibold">On this page</p>
              {sectionLinks}
            </div>
          </nav>
          <article className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-5 shadow-sm sm:px-8 print:border-0 print:px-0 print:shadow-none">
            {sections.map(({ id, heading, email, paragraphs }) => (
              <section
                key={id}
                className="space-y-3 py-6 print:break-inside-avoid print:space-y-2 print:py-3"
              >
                <h2
                  id={id}
                  tabIndex={-1}
                  className="scroll-mt-6 text-lg font-semibold focus:outline-none"
                >
                  {heading}
                </h2>
                {email && (
                  <a href={'mailto:' + email} className={HEADER_LINK}>
                    <ActionIcon name="mail" /> {email}
                  </a>
                )}
                {paragraphs.map((paragraph) => (
                  <p key={paragraph} className="leading-7 text-slate-700 print:leading-6">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
            <div className="py-4 print:hidden">
              <Link to={path} className={ACTION_BUTTON}>
                <ActionIcon name="up" /> Back to top
              </Link>
            </div>
          </article>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
