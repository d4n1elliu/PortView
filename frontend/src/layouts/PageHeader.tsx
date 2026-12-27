import type { ReactNode } from 'react'

import { MUTED_TEXT } from '../lib/styles'

interface Props {
  title: string
  description?: ReactNode
  children?: ReactNode
}

export default function PageHeader({ title, description, children }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold wrap-anywhere">{title}</h1>
        {description && <p className={MUTED_TEXT + ' mt-1'}>{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}
