import { RESEARCH_FILE_TYPES, RESEARCH_MAX_FILE_BYTES } from '../config'

const BYTES_IN_A_MEGABYTE = 1024 * 1024

export interface ResearchUpload {
  file: File | null
  title: string
  ticker: string
  documentDate: string
}

export function uploadProblem(upload: ResearchUpload, today: string): string | null {
  const { file, title, ticker, documentDate } = upload
  if (file === null) return 'Choose a file to upload.'
  if (!hasAllowedType(file.name)) {
    return `The file must be one of ${RESEARCH_FILE_TYPES.join(', ')}.`
  }
  if (file.size > RESEARCH_MAX_FILE_BYTES) {
    return `The file is larger than ${RESEARCH_MAX_FILE_BYTES / BYTES_IN_A_MEGABYTE} MB.`
  }
  if (file.size === 0) return 'The file is empty. Choose a file with text.'
  if (title.trim().length > 200) return 'Use 200 characters or fewer for the title.'
  if (title.trim() === '') return 'Give the document a title.'
  if (ticker === '') return 'Choose the ticker the document is about.'
  if (documentDate === '') return 'Choose the date of the document.'
  if (documentDate > today) return 'The date of the document cannot be in the future.'
  return null
}

function hasAllowedType(fileName: string): boolean {
  return RESEARCH_FILE_TYPES.some((type) => fileName.toLowerCase().endsWith(type))
}

const CHUNK_ANCHOR_PREFIX = 'chunk-'

export function chunkAnchor(position: number): string {
  return `${CHUNK_ANCHOR_PREFIX}${position}`
}

export function chunkPositionIn(hash: string): number | null {
  const match = /^#?chunk-([1-9]\d*)$/.exec(hash)
  const position = Number(match?.[1])
  return Number.isSafeInteger(position) ? position : null
}
