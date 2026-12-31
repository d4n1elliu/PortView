const paths = {
  up: 'M10 17V3m-6 6 6-6 6 6',
  down: 'M10 3v14m-6-6 6 6 6-6',
  left: 'M17 10H3m6-6-6 6 6 6',
  right: 'M3 10h14m-6-6 6 6-6 6',
  mail: 'M4 4h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 5l7 6 7-6',
  catalogue:
    'M4 3h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM6 7h8M6 10h8M6 13h5',
  account:
    'M10.5 6a3.25 3.25 0 1 1-6.5 0 3.25 3.25 0 0 1 6.5 0ZM2 17v-1a4 4 0 0 1 4-4h2.5a4 4 0 0 1 4 4v1M15.5 6v5M13 8.5h5',
  explore: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-4.6-3.4-2.1 4.7-4.7 2.1 2.1-4.7Z',
  add: 'M10 3v14M3 10h14',
  upload: 'M10 13V3m-4 4 4-4 4 4M3 12v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4',
  download: 'M10 3v10m-4-4 4 4 4-4M3 13v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3',
  refresh: 'M17 2v5h-5M3 18v-5h5M17 7A7.5 7.5 0 0 0 3 8M3 13a7.5 7.5 0 0 0 14-1',
}

export default function ActionIcon({
  name,
  className = '',
}: {
  name: keyof typeof paths
  className?: string
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={'size-4 shrink-0 ' + className}
    >
      <path d={paths[name]} />
    </svg>
  )
}
