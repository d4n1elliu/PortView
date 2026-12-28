const MAX_HIGHLIGHTS = 50

export default function Highlight({ text, term }: { text: string; term: string }) {
  if (!term) return text
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.split(new RegExp('(' + escaped + ')', 'gi')).map((part, index) =>
    index % 2 && index < MAX_HIGHLIGHTS * 2 ? (
      <mark key={index} className="bg-amber-200 text-slate-950">
        {part}
      </mark>
    ) : (
      part
    ),
  )
}
