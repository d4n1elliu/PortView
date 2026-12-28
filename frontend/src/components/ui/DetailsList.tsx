import type { ReactNode } from 'react'

interface Detail {
  label: string
  value: ReactNode
}

function DetailsList({ details }: { details: Detail[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm wrap-anywhere sm:gap-x-6">
      {details.map((detail) => (
        <div key={detail.label} className="contents">
          <dt className="text-slate-600">{detail.label}</dt>
          <dd>{detail.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export default DetailsList
