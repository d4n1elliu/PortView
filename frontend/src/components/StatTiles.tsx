import type { ReactNode } from 'react'

interface Stat {
  label: string
  value: ReactNode
}

function StatTiles({ stats }: { stats: Stat[] }) {
  const columns =
    stats.length === 6
      ? 'sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6'
      : stats.length === 8
        ? 'sm:grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]'
  return (
    <dl className={'grid gap-4 ' + columns}>
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 bg-white px-4 py-4"
        >
          <dt className="text-xs uppercase tracking-wide text-slate-500">{stat.label}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-2xl">
            {stat.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export default StatTiles
