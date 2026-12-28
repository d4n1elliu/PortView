import type { paths } from './generated/schema'
import type { ResearchUpload } from '../lib/research'
import { postForm, request, requestOrNull } from './client'
import type { ResearchDocument, ResearchDocumentDetail } from './types'

type Library = paths['/research/library']['get']
export type LibraryPage = Library['responses'][200]['content']['application/json']
export type LibraryDocument = LibraryPage['items'][number]
export type LibraryQuery = NonNullable<Library['parameters']['query']>

export function searchLibrary(params: string, signal: AbortSignal) {
  return request<LibraryPage>('/research/library?' + params, { signal })
}

export function getResearchDocument(
  id: string,
  signal?: AbortSignal,
): Promise<ResearchDocumentDetail | null> {
  const path = `/research/documents/${encodeURIComponent(id)}`
  return requestOrNull<ResearchDocumentDetail>(path, { signal })
}

export async function uploadResearchDocument(upload: ResearchUpload): Promise<ResearchDocument> {
  if (upload.file === null) throw new Error('Choose a file to upload.')
  return postForm<ResearchDocument>('/research/documents', {
    file: upload.file,
    title: upload.title.trim(),
    ticker: upload.ticker,
    document_date: upload.documentDate,
  })
}
