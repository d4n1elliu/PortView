import type { ReactNode } from 'react'

interface Stat {
  label: string
  value: ReactNode
}

function StatTiles({ stats }: { stats: Stat[] }) {
  return (
    <dl className="@container/stats grid grid-cols-6 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="@container col-span-full flex min-w-0 flex-wrap justify-between gap-x-2 gap-y-1 bg-white p-3 @max-[21rem]/stats:items-baseline @min-[21rem]/stats:col-span-3 @min-[21rem]/stats:flex-col @min-[21rem]/stats:py-4 @xl/stats:col-span-2 @xl/stats:px-5 @6xl/stats:col-span-1"
        >
          <dt className="text-sm font-medium text-slate-600">{stat.label}</dt>
          <dd className="text-[clamp(0.875rem,10cqi,1.25rem)] font-semibold tabular-nums wrap-anywhere @max-[21rem]/stats:ml-auto">
            {stat.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export default StatTiles
