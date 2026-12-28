import type { ReactNode } from 'react'

const TONES = {
  positive: 'bg-emerald-50 text-emerald-700',
  negative: 'bg-red-50 text-red-700',
  warning: 'bg-amber-50 text-amber-800',
  neutral: 'bg-slate-100 text-slate-700',
}

export type BadgeTone = keyof typeof TONES

function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-xs leading-4 font-medium wrap-anywhere ${TONES[tone]}`}
    >
      {children}
    </span>
  )
}

export default Badge
