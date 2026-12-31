import { useLayoutEffect } from 'react'
import { Link, useLocation } from 'react-router'

import ActionIcon from '../components/ui/ActionIcon'
import PortfolioPreview from '../features/landing/PortfolioPreview'
import harbour from '../features/landing/sydney-harbour.svg'
import { usePublicMotion } from '../features/landing/usePublicMotion'
import { usePageTitle } from '../hooks/usePageTitle'
import PublicHomeLink from '../layouts/PublicHomeLink'
import SiteFooter from '../layouts/SiteFooter'
import { BUTTON_BASE, COLOUR_TRANSITION, SECONDARY_BUTTON } from '../lib/styles'
import { ROUTES } from '../routes'

const repository = 'https://github.com/d4n1elliu/PortView'
const container = 'mx-auto w-full max-w-7xl px-[min(5vw,1.25rem)] sm:px-8 lg:px-12'
const primary =
  BUTTON_BASE +
  ' public-action min-h-12 bg-blue-700 px-4 py-3 text-white hover:bg-blue-800 sm:px-5 ' +
  COLOUR_TRANSITION
const navLink =
  'inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-slate-700 hover:text-blue-700'

function PublicHeader() {
  return (
    <header className="border-b border-slate-200/80 bg-white">
      <div
        className={
          container + ' flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-3 sm:py-4'
        }
      >
        <PublicHomeLink className="text-lg font-bold max-[22rem]:gap-1.5 max-[22rem]:text-base sm:gap-2.5 sm:text-2xl" />
        <nav aria-label="On this page" className="hidden items-center gap-5 md:flex">
          <Link className={navLink} to="#features">
            Features
          </Link>
          <Link className={navLink} to="#faq">
            FAQ
          </Link>
          <Link className={navLink} to="#about">
            About
          </Link>
        </nav>
        <nav
          aria-label="Account"
          className="flex flex-wrap items-center gap-1 max-[22rem]:gap-0 sm:gap-4"
        >
          <Link to={ROUTES.login} className={navLink + ' max-[22rem]:px-1.5'}>
            Sign in
          </Link>
          <Link
            to={ROUTES.createAccount}
            className={
              BUTTON_BASE +
              ' public-action min-h-11 bg-slate-900 px-3 py-2 text-white hover:bg-slate-700 max-[22rem]:px-2 sm:px-5 ' +
              COLOUR_TRANSITION
            }
          >
            Create account
          </Link>
        </nav>
      </div>
    </header>
  )
}

function Introduction() {
  return (
    <div className="@container/hero overflow-clip bg-linear-to-b from-[#fbfdff] via-[#ecf5ff] to-[#bfddff]">
      <div
        className={
          container +
          ' grid items-center gap-8 pt-10 sm:pt-14 @min-[60rem]/hero:grid-cols-2 @min-[60rem]/hero:gap-14 @min-[80rem]/hero:gap-20 @min-[80rem]/hero:pt-16'
        }
      >
        <div className="min-w-0 @max-[60rem]/hero:mx-auto @max-[60rem]/hero:max-w-xl @max-[60rem]/hero:text-center">
          <h1
            id="overview"
            tabIndex={-1}
            className="text-[clamp(1.65rem,11vw,4rem)] leading-[1.06] font-semibold tracking-[-0.037em] text-balance focus:outline-none @min-[60rem]/hero:text-[clamp(3.25rem,5vw,4.25rem)]"
          >
            <span className="public-enter block">See what drives</span>{' '}
            <span className="public-enter block text-blue-700 [--delay:65ms]">your returns.</span>
          </h1>
          <p className="public-enter mt-5 max-w-[29rem] text-base leading-relaxed text-pretty text-slate-600 [--delay:110ms] sm:text-lg @max-[60rem]/hero:mx-auto">
            Track Australian shares, dividends and cash. Measure your gains and losses after
            deposits and withdrawals.
          </p>
          <div className="public-enter mt-6 flex flex-wrap items-center gap-2 [--delay:165ms] sm:mt-7 sm:gap-3 @max-[60rem]/hero:justify-center">
            <Link to={ROUTES.demo} className={primary}>
              Explore demo <ActionIcon name="right" className="public-arrow" />
            </Link>
            <a
              href={repository}
              className={
                BUTTON_BASE + ' public-action min-h-12 px-4 py-3 sm:px-5 ' + SECONDARY_BUTTON
              }
            >
              <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 .5a11.8 11.8 0 0 0-3.73 23c.59.1.81-.26.81-.57v-2.2c-3.29.72-3.98-1.39-3.98-1.39-.54-1.37-1.32-1.73-1.32-1.73-1.07-.73.08-.72.08-.72 1.19.08 1.82 1.22 1.82 1.22 1.05 1.81 2.76 1.29 3.44.99.11-.77.41-1.29.75-1.59-2.62-.3-5.38-1.31-5.38-5.83 0-1.29.46-2.34 1.21-3.17-.12-.3-.52-1.5.12-3.12 0 0 .99-.32 3.25 1.21a11.1 11.1 0 0 1 5.91 0c2.25-1.53 3.24-1.21 3.24-1.21.65 1.62.24 2.82.12 3.12.76.83 1.22 1.88 1.22 3.17 0 4.53-2.77 5.53-5.4 5.82.43.37.8 1.09.8 2.2v3.23c0 .31.22.68.82.57A11.8 11.8 0 0 0 12 .5Z" />
              </svg>
              <span>
                <span className="max-[23rem]:sr-only">View on </span>GitHub
              </span>
            </a>
          </div>
          <p className="public-enter mt-3 text-sm text-slate-600 [--delay:210ms]">
            Fictional portfolio. No sign-in required.
          </p>
        </div>
        <div data-reveal className="mx-auto w-full min-w-0 max-w-xl [--delay:100ms]">
          <PortfolioPreview />
        </div>
      </div>
      <img
        data-reveal
        alt=""
        src={harbour}
        width="1600"
        height="264"
        className="public-harbour pointer-events-none h-36 w-full object-cover object-[42%_bottom] sm:h-48 lg:h-auto"
      />
    </div>
  )
}

const features = [
  {
    title: 'Performance',
    icon: 'M3 4v16h18M6 15l4-5 4 3 6-8m-5 0h5v5',
    description: 'Compare returns with a benchmark and see which shares contributed most.',
  },
  {
    title: 'Holdings & allocation',
    icon: 'M10 3a9 9 0 1 0 11 11H10ZM14 2v8h8a9 9 0 0 0-8-8Z',
    description: 'Check the weight of each holding and see how far it sits from your target.',
  },
  {
    title: 'Income & cash flow',
    icon: 'M3 7v12a2 2 0 0 0 2 2h15V7H5a2 2 0 0 1 0-4h12v4m4 5h-5a2 2 0 0 0 0 4h5Z',
    description: 'Trace each change in cash back to a trade, dividend, deposit or withdrawal.',
  },
]

function Features() {
  return (
    <section
      id="features"
      tabIndex={-1}
      aria-label="Portfolio features"
      className={
        container +
        ' grid gap-8 py-12 focus:outline-none sm:py-16 md:grid-cols-3 md:gap-0 md:divide-x md:divide-slate-200'
      }
    >
      {features.map(({ title, icon, description }) => (
        <div data-reveal key={title} className="md:px-6 md:first:pl-0 md:last:pr-0 lg:px-12">
          <svg
            aria-hidden="true"
            className="size-8 text-blue-700"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="1.7"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={icon} pathLength="1" />
          </svg>
          <h2 className="mt-4 text-xl font-semibold tracking-tight">{title}</h2>
          <p className="mt-2 leading-relaxed text-slate-600">{description}</p>
        </div>
      ))}
    </section>
  )
}

const questions = [
  [
    'Do I need an account to explore PortView?',
    'Open the read-only demo to explore five fictional holdings. Switch the chart period, then filter holdings by gain or loss and open a position to see its purchase price.',
  ],
  [
    'How do I build a sample portfolio?',
    'Create an account and verify your email. Start with a deposit in Cash, then record a purchase in Trades. You can also import sample transactions from a CSV file.',
  ],
  [
    'Where do the prices come from?',
    'Personal portfolios use daily closing prices for ASX-listed shares. The demo uses a fixed series of fictional prices so you can repeat the same comparison.',
  ],
  [
    'Can I connect a broker or place an order?',
    'PortView is a simulation. It records sample transactions and never sends orders to a broker. Use fictional data only and keep personal financial records out of the app.',
  ],
]

function Questions() {
  return (
    <section
      id="faq"
      tabIndex={-1}
      aria-labelledby="faq-title"
      className="border-y border-slate-200 bg-slate-50 focus:outline-none"
    >
      <div
        data-reveal
        className={container + ' grid gap-6 py-12 sm:py-16 lg:grid-cols-[2fr_3fr] lg:gap-16'}
      >
        <div>
          <h2 id="faq-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Common questions
          </h2>
          <Link to={ROUTES.demo} className={primary + ' mt-6'}>
            Open demo portfolio <ActionIcon name="right" className="public-arrow" />
          </Link>
        </div>
        <div className="min-w-0 divide-y divide-slate-200">
          {questions.map(([question, answer]) => (
            <details key={question} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-4 font-medium hover:text-blue-700 [&::-webkit-details-marker]:hidden">
                {question}
                <ActionIcon name="add" className="text-blue-700 group-open:rotate-45" />
              </summary>
              <p className="pb-5 leading-relaxed text-slate-600">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

export default function LandingPage() {
  const location = useLocation()
  const page = usePublicMotion()
  usePageTitle('Portfolio analytics for Australian shares')

  useLayoutEffect(() => {
    const target = document.getElementById(location.hash.slice(1))
    if (target) {
      target.focus({ preventScroll: true })
      target.scrollIntoView?.()
    } else {
      document.getElementById('home')?.scrollIntoView?.()
    }
  }, [location])

  return (
    <div ref={page} id="home" className="public-page bg-white text-slate-950 wrap-anywhere">
      <Link
        to="#overview"
        className="sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:not-sr-only focus:rounded-lg focus:bg-white focus:p-3"
      >
        Skip to content
      </Link>
      <PublicHeader />
      <main>
        <Introduction />
        <Features />
        <Questions />
        <section
          id="about"
          data-reveal
          aria-label="About PortView"
          tabIndex={-1}
          className={
            container + ' flex flex-wrap items-center justify-between gap-5 py-9 focus:outline-none'
          }
        >
          <div>
            <h2 className="text-lg font-semibold">About PortView</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Built by Daniel Liu with React, TypeScript, FastAPI and PostgreSQL.
            </p>
          </div>
          <a
            className={BUTTON_BASE + ' public-action min-h-11 px-4 ' + SECONDARY_BUTTON}
            href={repository + '/blob/main/README.md#architecture'}
          >
            View architecture <ActionIcon name="right" className="public-arrow" />
          </a>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
