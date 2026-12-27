import type { ReactNode } from 'react'

interface Stat {
  label: string
  value: ReactNode
}

const styles = {
  cards: {
    grid: 'gap-4',
    tile: 'rounded-lg border border-slate-200 p-4',
    label: 'text-xs uppercase tracking-wide text-slate-500',
    value: 'text-xl sm:text-2xl',
  },
  compact: {
    grid: 'gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200',
    tile: '@container px-3 py-4 sm:px-5',
    label: 'text-sm font-medium text-slate-600',
    value: 'text-[clamp(0.875rem,11.5cqi,1.25rem)]',
  },
}

function StatTiles({ stats, compact = false }: { stats: Stat[]; compact?: boolean }) {
  const style = compact ? styles.compact : styles.cards
  const columns =
    stats.length === 6
      ? (compact ? 'grid-cols-2' : 'sm:grid-cols-2') + ' md:grid-cols-3 xl:grid-cols-6'
      : stats.length === 8
        ? 'sm:grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]'
  return (
    <dl className={'grid ' + style.grid + ' ' + columns}>
      {stats.map((stat) => (
        <div
          key={stat.label}
          className={'flex min-w-0 flex-col justify-between bg-white ' + style.tile}
        >
          <dt className={style.label}>{stat.label}</dt>
          <dd className={'mt-1 font-semibold tabular-nums wrap-anywhere ' + style.value}>
            {stat.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export default StatTiles
