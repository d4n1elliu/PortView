import { Link } from 'react-router'

import ActionIcon from '../components/ui/ActionIcon'
import PageLayout from '../layouts/PageLayout'
import { BUTTON_BASE, COLOUR_TRANSITION, SECONDARY_BUTTON } from '../lib/styles'
import { ROUTES } from '../routes'
import illustration from './assistant-illustration.svg'

const ACTION = `${BUTTON_BASE} min-h-11 px-4 py-2 text-center wrap-anywhere @max-[12rem]:px-2`

export default function AssistantStatusPage() {
  return (
    <PageLayout centered>
      <div className="@container/panel mx-auto w-full max-w-6xl overflow-hidden rounded-3xl border border-slate-200 shadow-sm">
        <div className="grid items-center bg-linear-to-t from-white from-50% to-blue-50 @2xl:grid-cols-2 @2xl:bg-linear-to-r @2xl:from-40%">
          <div className="@container px-[min(1.25rem,6vw)] pb-8 text-center @max-[16rem]:[&_svg]:hidden @xl:px-10 @xl:pb-12 @2xl:py-14 @2xl:pr-0 @2xl:text-left @4xl:pl-16 @6xl:py-20 @6xl:pl-20">
            <p
              id="assistant-status"
              className="inline-flex max-w-full items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-800 ring-1 ring-blue-100 ring-inset"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                className="size-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <circle cx="10" cy="10" r="8" />
                <path d="M10 5.5V10l3 2" />
              </svg>
              Work in progress
            </p>
            <h1
              aria-describedby="assistant-status"
              className="mt-4 text-3xl leading-tight font-semibold tracking-tight text-balance text-slate-950 @max-[12rem]:text-xl @xl/panel:text-4xl @4xl/panel:text-5xl"
            >
              Portfolio assistant
            </h1>
            <p className="mx-auto mt-4 max-w-md leading-relaxed text-balance text-slate-600 @2xl/panel:mx-0 @4xl/panel:text-lg @4xl/panel:leading-8">
              We’re building an AI assistant to help you understand how your holdings and trades
              affect your returns.
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 @min-[24rem]:flex-row @2xl/panel:justify-start">
              <Link
                className={`${ACTION} bg-slate-900 text-white hover:bg-slate-700 active:bg-slate-800 ${COLOUR_TRANSITION}`}
                to={ROUTES.dashboard}
              >
                <ActionIcon name="left" />
                Back to dashboard
              </Link>
              <Link className={`${ACTION} ${SECONDARY_BUTTON}`} to={ROUTES.research}>
                <ActionIcon name="catalogue" />
                Browse research
              </Link>
            </div>
          </div>
          <img
            alt=""
            src={illustration}
            width="520"
            height="420"
            className="mx-auto w-full max-w-[min(16rem,30svh)] @max-2xl:order-first @xl:max-w-80 @2xl:max-w-none @4xl:p-4"
          />
        </div>
      </div>
    </PageLayout>
  )
}
