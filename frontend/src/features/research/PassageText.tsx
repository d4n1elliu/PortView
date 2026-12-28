import { memo } from 'react'

import Highlight from './Highlight'

function inline(text: string, term: string) {
  return text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g).map((part, i) => {
    if (i % 2 === 0) return <Highlight key={i} text={part} term={term} />
    return part.startsWith('**') ? (
      <strong key={i}>
        <Highlight text={part.slice(2, -2)} term={term} />
      </strong>
    ) : (
      <em key={i}>
        <Highlight text={part.slice(1, -1)} term={term} />
      </em>
    )
  })
}

interface Props {
  text: string
  nextText?: string
  term: string
  markdown: boolean
}

// Only style plain text. Embedded HTML, images and external links stay inert.
function PassageText({ text, nextText, term, markdown }: Props) {
  const style = 'max-w-[76ch] leading-7 wrap-anywhere whitespace-pre-wrap text-slate-800'
  if (!markdown)
    return (
      <p className={style}>
        <Highlight text={text} term={term} />
      </p>
    )
  const blocks = text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)
  const last = blocks.at(-1) ?? ''
  // Keep a repeated heading with its paragraph across overlapping passages.
  if (
    !term &&
    blocks.length > 1 &&
    /^#{1,6} +.+$/.test(last) &&
    nextText?.split(/\r?\n/, 1)[0] === last
  ) {
    blocks.pop()
  }
  return (
    <div className={style + ' space-y-3'}>
      {blocks.map((block, i) => {
        const heading = /^#{1,6} +(.+)$/.exec(block)
        if (heading)
          return (
            <h3 key={i} className="text-lg font-semibold text-slate-950">
              {inline(heading[1], term)}
            </h3>
          )
        const lines = block.split('\n')
        if (lines.every((line) => /^[-*] /.test(line))) {
          return (
            <ul key={i} className="list-disc space-y-1 pl-5 marker:text-slate-600">
              {lines.map((line, j) => (
                <li key={j}>{inline(line.slice(2), term)}</li>
              ))}
            </ul>
          )
        }
        return <p key={i}>{inline(block, term)}</p>
      })}
    </div>
  )
}

export default memo(PassageText)
