import type { ReactNode } from 'react'

interface Stat {
  label: string
  value: ReactNode
}

const grid =
  '@container/stats grid grid-cols-6 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200'
const tile =
  '@container col-span-full flex min-w-0 flex-wrap justify-between gap-x-2 gap-y-1 bg-white px-2 py-3 @max-[21rem]/stats:items-baseline @min-[21rem]/stats:col-span-3 @min-[21rem]/stats:flex-col @min-[21rem]/stats:py-4 @xl/stats:col-span-2 @xl/stats:px-4 @6xl/stats:col-span-1'

export function StatTilesLoading() {
  return (
    <div className={grid} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <div key={index} className={tile}>
          <div className="my-1 h-3 w-2/5 rounded bg-slate-100" />
          <div className="my-1 h-4 w-1/2 rounded bg-slate-200" />
        </div>
      ))}
    </div>
  )
}

function StatTiles({ stats }: { stats: Stat[] }) {
  return (
    <dl className={grid}>
      {stats.map((stat) => (
        <div key={stat.label} className={tile}>
          <dt className="text-sm font-medium text-slate-600">{stat.label}</dt>
          <dd className="text-[clamp(0.875rem,9cqi,1.25rem)] font-semibold tracking-tight tabular-nums wrap-anywhere @max-[21rem]/stats:ml-auto">
            {stat.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export default StatTiles
