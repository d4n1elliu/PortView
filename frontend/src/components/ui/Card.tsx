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
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4 pb-3 sm:px-6 sm:pt-5">
        <Heading className="text-lg font-semibold wrap-anywhere">{title}</Heading>
        {aside && (
          <div className="min-w-0 max-w-full text-sm wrap-anywhere text-slate-600">{aside}</div>
        )}
      </div>
      <div className={padded ? 'px-4 pb-4 sm:px-6 sm:pb-6' : ''}>{children}</div>
    </section>
  )
}

export default Card
