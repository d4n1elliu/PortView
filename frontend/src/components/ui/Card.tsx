import type { ReactNode } from 'react'

interface CardProps {
  title: string
  heading?: 'h1' | 'h2'
  /** Shown on the right of the title, for example a row count. */
  aside?: ReactNode
  /** Set to false for content that should reach the card's edges, such as a table. */
  padded?: boolean
  children: ReactNode
}

function Card({ title, heading: Heading = 'h2', aside, padded = true, children }: CardProps) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-6 pt-5 pb-3">
        <Heading className="text-lg font-semibold wrap-anywhere">{title}</Heading>
        {aside && <div className="text-sm text-slate-600">{aside}</div>}
      </div>
      <div className={padded ? 'px-6 pb-6' : ''}>{children}</div>
    </section>
  )
}

export default Card
