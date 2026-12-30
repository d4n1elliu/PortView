import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

interface Props {
  label: string
  className: string
  children: ReactNode
}

// Mobile WebKit doesn't reliably scroll a focused region with the arrow keys.
function scrollWithArrows(event: KeyboardEvent<HTMLDivElement>) {
  if (
    event.target !== event.currentTarget ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  event.currentTarget.scrollLeft += event.key === 'ArrowRight' ? 40 : -40
}

export default function ScrollableTable({ label, className, children }: Props) {
  const viewport = useRef<HTMLDivElement>(null)
  const table = useRef<HTMLTableElement>(null)
  const [overflows, setOverflows] = useState(false)
  const hint = useId()

  useLayoutEffect(() => {
    const container = viewport.current!
    const content = table.current!
    function measure() {
      setOverflows(container.scrollWidth > container.clientWidth)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    observer.observe(content)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      {overflows && (
        <p id={hint} className="px-4 py-2 text-xs text-slate-600 print:hidden">
          <span aria-hidden="true">↔ </span>Scroll horizontally to see all columns.
        </p>
      )}
      <div
        ref={viewport}
        className="overflow-x-auto focus-visible:-outline-offset-2"
        role={overflows ? 'region' : undefined}
        aria-label={overflows ? label : undefined}
        aria-describedby={overflows ? hint : undefined}
        tabIndex={overflows ? 0 : undefined}
        onKeyDown={overflows ? scrollWithArrows : undefined}
      >
        <table ref={table} className={className}>
          <caption className="sr-only">{label}</caption>
          {children}
        </table>
      </div>
    </>
  )
}
