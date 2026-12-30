import { ApiError, postJson, request, requestNoContent } from '../../api/client'
import type { components } from '../../api/generated/schema'

type Schema = components['schemas']
export type SavedView = Schema['SavedViewRead']
export type SavedViewList = Schema['SavedViewList']
export type ViewSettings = SavedView['settings']
export type HoldingsView = Required<Schema['HoldingsView']>
export type TradesView = Required<Schema['TradesView']>
export type HoldingSort = NonNullable<HoldingsView['sort']>

const VIEWS = '/saved-views'

export function listSavedViews(signal: AbortSignal) {
  return request<SavedViewList>(VIEWS, { signal })
}

export async function getSavedView(id: string, signal: AbortSignal) {
  try {
    return await request<SavedView>(VIEWS + '/' + encodeURIComponent(id), { signal })
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return null
    throw error
  }
}

export async function saveView(name: string, settings: ViewSettings, original?: SavedView) {
  const input = { name, settings } satisfies Schema['ViewInput']
  try {
    if (!original) return await postJson<SavedView>(VIEWS, input)
    const update = { ...input, revision: original.revision } satisfies Schema['ViewUpdate']
    return await request<SavedView>(VIEWS + '/' + original.id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(update),
    })
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      const body = error.body
      if (body && typeof body === 'object' && 'detail' in body && Array.isArray(body.detail))
        throw new Error('Check the view name, filters and dates, then try again.')
    }
    throw error
  }
}

export function deleteView(view: SavedView) {
  return requestNoContent(VIEWS + '/' + view.id + '?revision=' + view.revision, {
    method: 'DELETE',
  })
}
