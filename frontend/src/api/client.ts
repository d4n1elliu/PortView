import { API_URL } from '../config'

/** Thrown when an API request fails or its response is unusable. */
export class ApiError extends Error {
  /** HTTP status code, or 0 if the request never reached the API. */
  readonly status: number
  readonly body: unknown
  readonly retryAfterSeconds: number | null
  readonly requestId: string | null

  constructor(
    message: string,
    status: number,
    body: unknown = null,
    retryAfterSeconds: number | null = null,
    requestId: string | null = null,
  ) {
    super(status >= 500 && requestId ? `${message} Reference ${requestId}` : message)
    this.name = 'ApiError'
    this.status = status
    this.body = status < 500 ? body : null
    this.retryAfterSeconds = retryAfterSeconds
    this.requestId = requestId
  }
}

export const NOT_SIGNED_IN = 401
const NOT_FOUND = 404
const SIGNED_OUT_PATHS = new Set([
  '/auth/login',
  '/auth/login/verify',
  '/auth/me',
  '/auth/logout',
  '/auth/register',
  '/auth/register/complete',
  '/auth/forgot-password',
  '/auth/reset-password',
])

let onSessionExpired: (() => void) | null = null

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  let response: Response
  try {
    // Sends the session cookie, which the browser leaves out by default when
    // the API is on a different address, as it is in development.
    response = await fetch(`${API_URL}${path}`, { credentials: 'include', ...init })
  } catch (error) {
    if (isAbortError(error)) throw error
    throw new ApiError('Could not reach PortView. Check your connection and try again.', 0)
  }

  if (response.status === NOT_SIGNED_IN && !SIGNED_OUT_PATHS.has(path)) onSessionExpired?.()
  if (!response.ok) {
    // An error response may have no JSON body.
    const body = await readJson(response)
    const retryAfter = Number(response.headers.get('Retry-After')) || null
    const requestId = requestReference(response.headers, body)
    const message = errorMessage(body, response.status, requestId)
    throw new ApiError(message, response.status, body, retryAfter, requestId)
  }
  return response
}

function invalidResponse(response: Response) {
  return new ApiError(
    'PortView returned an invalid response.',
    response.status,
    null,
    null,
    requestReference(response.headers, null),
  )
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch (error) {
    if (isAbortError(error)) throw error
    if (!response.ok) return null
    throw invalidResponse(response)
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await send(path, init)
  const body = await readJson(response)
  if (body == null) throw invalidResponse(response)
  return body as T
}

export async function requestRows<T extends object>(
  path: string,
  init?: RequestInit,
): Promise<T[]> {
  const response = await send(path, init)
  const body = await readJson(response)
  if (
    !Array.isArray(body) ||
    body.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
  ) {
    throw invalidResponse(response)
  }
  return body as T[]
}

export async function requestNoContent(path: string, init: RequestInit): Promise<void> {
  await send(path, init)
}

export async function requestOrNull<T>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const response = await send(path, init)
    if (response.status === 204) return null
    return (await readJson(response)) as T | null
  } catch (error) {
    if (error instanceof ApiError && error.status === NOT_FOUND) return null
    throw error
  }
}

export async function requestFile(path: string, init?: RequestInit): Promise<Blob> {
  return (await send(path, init)).blob()
}

function jsonPost(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  }
}

export function postJson<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>(path, { ...jsonPost(body), signal })
}

export function postNoContent(path: string, body?: unknown): Promise<void> {
  return requestNoContent(path, jsonPost(body))
}

export async function requestStream(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<ReadableStream<Uint8Array>> {
  const response = await send(path, { ...jsonPost(body), signal })
  if (response.body === null) throw new ApiError('The response had no body to read.', 0)
  return response.body
}

export function postForm<T>(path: string, fields: Record<string, string | File>): Promise<T> {
  const form = new FormData()
  Object.entries(fields).forEach(([name, value]) => form.append(name, value))
  return request<T>(path, { method: 'POST', body: form })
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function requestReference(headers: Headers, body: unknown): string | null {
  const id =
    headers.get('X-Request-ID') ??
    (typeof body === 'object' && body !== null && 'request_id' in body ? body.request_id : null)
  return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id) ? id : null
}

function errorMessage(body: unknown, status: number, requestId: string | null): string {
  if (status >= 500 && status !== 503) {
    if (requestId) return 'PortView could not complete the request.'
  } else if (typeof body === 'object' && body !== null && 'detail' in body) {
    if (typeof body.detail === 'string') return body.detail
  }
  return `The request failed (HTTP ${status}).`
}
