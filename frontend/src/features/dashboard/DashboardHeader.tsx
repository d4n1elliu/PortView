import { useEffect } from 'react'
import { Link } from 'react-router'

import Button from '../../components/ui/Button'
import { useHeaderDisclosure } from '../../layouts/useHeaderDisclosure'
import { formatCount } from '../../lib/format'
import { HEADER_LINK } from '../../lib/styles'
import { ROUTES } from '../../routes'
import type { ChartId } from './api'
import { chartNames, chartTarget } from './layout'

const links = [
  { to: ROUTES.reports, label: 'Reports', icon: 'M3 16.5h14M5 13V8m5 5V3m5 10V6' },
  { to: ROUTES.statement, label: 'Statement', icon: 'M12 2H4v16h12V6l-4-4Zm0 0v4h4M7 10h6m-6 4h4' },
]

interface SectionProps {
  charts: ChartId[]
  showMarket: boolean
}

function SectionJump({ charts, showMarket }: SectionProps) {
  const { open, setOpen, panelId, container, toggle } = useHeaderDisclosure()
  const sections = [
    { id: 'portfolio-health', label: 'Portfolio health' },
    ...(showMarket ? [{ id: 'market-data', label: 'Market data' }] : []),
    ...charts.map((id) => ({ id: chartTarget(id), label: chartNames[id] })),
  ]

  useEffect(() => {
    if (open) document.getElementById(panelId)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, panelId])

  function jump(id: string) {
    const target = document.getElementById(id)
    setOpen(false)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <div ref={container} className="relative ml-auto shrink-0">
      <Button
        ref={toggle}
        variant="secondary"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label="Jump to dashboard section"
        onClick={() => setOpen(!open)}
      >
        Jump to
        <svg
          aria-hidden="true"
          className="size-4"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m5 8 5 5 5-5" />
        </svg>
      </Button>
      {open && (
        <nav
          id={panelId}
          aria-label="Dashboard sections"
          className="absolute top-full right-0 z-20 mt-2 max-h-[60dvh] w-[min(19rem,100cqi)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
        >
          {sections.map(({ id, label }) => (
            <button
              type="button"
              key={id}
              className="flex min-h-11 w-full items-center rounded-lg px-3 py-2 text-left text-sm font-medium wrap-anywhere hover:bg-slate-100 focus-visible:bg-slate-100"
              onClick={() => jump(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}

interface Props extends SectionProps {
  unread: number | null
  loadingLayout: boolean
  onCustomise?: () => void
}

export default function DashboardHeader({
  unread,
  loadingLayout,
  onCustomise,
  charts,
  showMarket,
}: Props) {
  const alertLabel = unread
    ? formatCount(unread, 'unread price alert', 'unread price alerts')
    : null
  return (
    <div className="@container/toolbar flex flex-wrap items-center gap-x-2 gap-y-3">
      <div className="@container/title mr-auto flex min-h-11 min-w-0 flex-1 basis-28 flex-wrap items-center gap-2 sm:min-h-10">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        {unread === null && (
          <span
            aria-hidden="true"
            className="hidden h-8 w-20 rounded-full bg-slate-200 @min-[14rem]/title:block @min-[19rem]/title:w-38"
          />
        )}
        {unread !== null && alertLabel && (
          <Link
            className="inline-flex min-h-8 items-center rounded-full bg-slate-900 px-2 text-xs font-medium text-white hover:bg-slate-700 @min-[19rem]/title:px-3 @min-[19rem]/title:text-sm"
            aria-label={alertLabel}
            title={alertLabel}
            to={ROUTES.priceAlerts + '?unread=1'}
          >
            <span className="@min-[19rem]/title:hidden">{unread} unread</span>
            <span className="@max-[19rem]/title:hidden">{alertLabel}</span>
          </Link>
        )}
      </div>
      {loadingLayout && (
        <span aria-hidden="true" className="size-11 rounded-lg bg-slate-200 sm:h-10 sm:w-32" />
      )}
      {onCustomise && (
        <Button
          variant="secondary"
          aria-haspopup="dialog"
          onClick={(event) => {
            // WebKit needs a focused trigger to restore focus when the dialog closes.
            event.currentTarget.focus({ preventScroll: true })
            onCustomise()
          }}
          aria-label="Customise dashboard"
          title="Customise dashboard"
          className="max-sm:size-11 max-sm:px-0!"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          >
            <path d="M2 6h3m4 0h9M2 14h9m4 0h3" />
            <circle cx="7" cy="6" r="2" />
            <circle cx="13" cy="14" r="2" />
          </svg>
          <span className="max-sm:sr-only">Customise</span>
        </Button>
      )}
      <SectionJump charts={charts} showMarket={showMarket} />
      <div className="flex flex-wrap items-center gap-2 @max-[44rem]/toolbar:w-full">
        {links.map(({ to, label, icon }) => (
          <Link
            key={to}
            to={to}
            aria-label={'Portfolio ' + label.toLowerCase()}
            className={HEADER_LINK + ' flex-1 sm:flex-none'}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={icon} />
            </svg>
            {label}
          </Link>
        ))}
      </div>
    </div>
  )
}
