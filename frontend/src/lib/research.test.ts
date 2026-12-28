import { describe, expect, it } from 'vitest'

import { RESEARCH_MAX_FILE_BYTES } from '../config'
import { chunkAnchor, chunkPositionIn, uploadProblem } from './research'
import type { ResearchUpload } from './research'

const TODAY = '2026-11-21'

function fileNamed(name: string, size = 1000): File {
  const file = new File(['x'], name)
  Object.defineProperty(file, 'size', { value: size })
  return file
}

function upload(fields: Partial<ResearchUpload> = {}): ResearchUpload {
  return {
    file: fileNamed('bhp-note.pdf'),
    title: 'BHP note',
    ticker: 'BHP',
    documentDate: '2026-11-13',
    ...fields,
  }
}

describe('uploadProblem', () => {
  it('accepts a complete upload', () => {
    expect(uploadProblem(upload(), TODAY)).toBeNull()
  })

  it('accepts each allowed file type, whatever the capital letters', () => {
    for (const name of ['note.PDF', 'note.md', 'note.txt']) {
      expect(uploadProblem(upload({ file: fileNamed(name) }), TODAY)).toBeNull()
    }
  })

  it.each([
    [{ file: null }, 'Choose a file to upload.'],
    [{ file: fileNamed('note.docx') }, 'The file must be one of .pdf, .md, .txt.'],
    [
      { file: fileNamed('note.pdf', RESEARCH_MAX_FILE_BYTES + 1) },
      'The file is larger than 10 MB.',
    ],
    [{ file: fileNamed('empty.txt', 0) }, 'The file is empty. Choose a file with text.'],
    [{ title: 'a'.repeat(201) }, 'Use 200 characters or fewer for the title.'],
    [{ title: '  ' }, 'Give the document a title.'],
    [{ ticker: '' }, 'Choose the ticker the document is about.'],
    [{ documentDate: '' }, 'Choose the date of the document.'],
    [{ documentDate: '2026-11-22' }, 'The date of the document cannot be in the future.'],
  ])('refuses %o', (fields, problem) => {
    expect(uploadProblem(upload(fields), TODAY)).toBe(problem)
  })
})

describe('chunk anchors', () => {
  it('names the anchor of a chunk by its position', () => {
    expect(chunkAnchor(3)).toBe('chunk-3')
  })

  it('reads the position back from the address of a page', () => {
    expect(chunkPositionIn('#chunk-3')).toBe(3)
    expect(chunkPositionIn('chunk-12')).toBe(12)
  })

  it.each([
    '',
    '#',
    '#chunk-',
    '#chunk-0',
    '#chunk-1.5',
    '#chunk-abc',
    '#chunk-1e3',
    '#chunk-99#',
    '#chunk-9007199254740992',
    '#other-3',
  ])('finds no chunk in %o', (hash) => {
    expect(chunkPositionIn(hash)).toBeNull()
  })
})
