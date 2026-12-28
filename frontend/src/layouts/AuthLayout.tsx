import { useEffect, useRef, type ReactNode } from 'react'

import { APP_NAME, APP_TAGLINE } from '../config'
import { usePageTitle } from '../hooks/usePageTitle'
import { SUMMARY_BACKGROUND } from '../lib/styles'
import portfolioLines from './portfolio-lines.svg'
import SiteFooter from './SiteFooter'

interface AuthLayoutProps {
  title: string
  preserveForm?: boolean
  children: ReactNode
}

export default function AuthLayout({ title, children, preserveForm }: AuthLayoutProps) {
  usePageTitle(title)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus()
  }, [title])

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-950">
      <div className="@container/auth flex flex-1 items-center justify-center px-[min(1rem,5vw)] py-6 sm:px-8 sm:py-10">
        <div className="grid w-full max-w-md overflow-hidden wrap-anywhere rounded-2xl bg-white shadow-xl shadow-slate-900/5 ring-1 ring-slate-200 @min-[60rem]/auth:min-h-[34rem] @min-[60rem]/auth:max-w-5xl @min-[60rem]/auth:grid-cols-[5fr_6fr]">
          <header
            className={
              SUMMARY_BACKGROUND +
              ' relative flex min-w-0 flex-col overflow-hidden p-[min(1.25rem,6vw)] text-white sm:p-7 @min-[60rem]/auth:p-10 @min-[76rem]/auth:p-12'
            }
          >
            <div className="flex flex-wrap items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
              <img
                src="/favicon.svg"
                width="34"
                height="34"
                alt=""
                className="size-8 @min-[60rem]/auth:size-9"
              />
              {APP_NAME}
            </div>
            <p className="relative z-10 mt-3 max-w-sm text-sm leading-relaxed text-slate-200 max-sm:[@media(max-height:32rem)]:sr-only @min-[60rem]/auth:mt-14 @min-[60rem]/auth:text-[1.65rem] @min-[60rem]/auth:leading-snug @min-[60rem]/auth:font-medium @min-[60rem]/auth:tracking-tight @min-[60rem]/auth:text-white">
              {APP_TAGLINE}
            </p>
            <img
              alt=""
              src={portfolioLines}
              width="480"
              height="248"
              className="absolute inset-x-0 bottom-0 hidden w-full @min-[60rem]/auth:block"
            />
          </header>
          <main
            id="main-content"
            className="flex min-w-0 items-center px-[min(1.25rem,6vw)] py-7 sm:p-8 @min-[60rem]/auth:p-12"
          >
            <div className="mx-auto w-full min-w-0 max-w-sm space-y-6">
              <h1
                ref={heading}
                tabIndex={-1}
                className="text-2xl font-semibold tracking-tight text-balance focus:outline-none sm:text-3xl"
              >
                {title}
              </h1>
              {children}
            </div>
          </main>
        </div>
      </div>
      <SiteFooter newTab={preserveForm} />
    </div>
  )
}
