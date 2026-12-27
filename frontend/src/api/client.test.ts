import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, request, requestFile, setSessionExpiredHandler } from './client'

function answerWith(status: number, body?: unknown, headers?: Record<string, string>) {
  const text = body === undefined ? null : JSON.stringify(body)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(text, { status, headers })),
  )
}

async function failureOf(path: string): Promise<ApiError> {
  const error = await request(path).catch((thrown: unknown) => thrown)
  expect(error).toBeInstanceOf(ApiError)
  return error as ApiError
}

afterEach(() => setSessionExpiredHandler(null))

describe('request', () => {
  it('returns the JSON body and sends the session cookie', async () => {
    answerWith(200, [{ ticker: 'BHP' }])

    expect(await request('/holdings')).toEqual([{ ticker: 'BHP' }])
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/holdings$/), {
      credentials: 'include',
    })
  })

  it('returns null for an answer with no body', async () => {
    answerWith(204)

    expect(await request('/auth/logout')).toBeNull()
  })

  it("throws the API's own message and how long to wait", async () => {
    answerWith(429, { detail: 'Too many failed sign-ins.' }, { 'Retry-After': '90' })

    const error = await failureOf('/auth/login')

    expect(error.message).toBe('Too many failed sign-ins.')
    expect(error.status).toBe(429)
    expect(error.retryAfterSeconds).toBe(90)
  })

  it('falls back to the status when the error has no message', async () => {
    answerWith(500)

    expect((await failureOf('/holdings')).message).toBe('The request failed (HTTP 500).')
  })

  it('shows the server reference without exposing unexpected failure details', async () => {
    const reference = 'a'.repeat(32)
    answerWith(500, { detail: 'private error' }, { 'X-Request-ID': reference })

    const error = await failureOf('/holdings')

    expect(error.requestId).toBe(reference)
    expect(error.body).toBeNull()
    expect(error.message).toContain(`Reference ${reference}`)
    expect(error.message).not.toContain('private')
  })

  it('uses a valid body reference if the response header was stripped', async () => {
    const reference = 'c'.repeat(32)
    answerWith(500, { request_id: reference })

    expect((await failureOf('/holdings')).requestId).toBe(reference)
  })

  it('keeps validation errors readable without appending a reference', async () => {
    const reference = 'b'.repeat(32)
    answerWith(422, { detail: 'Choose an earlier date.' }, { 'X-Request-ID': reference })

    const error = await failureOf('/holdings')

    expect(error.requestId).toBe(reference)
    expect(error.message).toBe('Choose an earlier date.')
  })

  it('ignores malformed request IDs and unexpected server details', async () => {
    answerWith(500, { detail: 'private error' }, { 'X-Request-ID': 'unexpected-text' })
    const error = await failureOf('/holdings')

    expect(error.requestId).toBeNull()
    expect(error.message).toBe('The request failed (HTTP 500).')
  })

  it('reports an API that cannot be reached with status 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    expect((await failureOf('/holdings')).status).toBe(0)
  })

  it('lets a cancelled request through unchanged', async () => {
    const cancelled = new DOMException('Cancelled', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(cancelled))

    await expect(request('/holdings')).rejects.toBe(cancelled)
  })
})

describe('requestFile', () => {
  it('returns the file the API answers with', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('trade_date,ticker\n')),
    )

    expect(await (await requestFile('/trades/export')).text()).toBe('trade_date,ticker\n')
  })

  it('throws the same errors as request', async () => {
    answerWith(422, { detail: 'The start date must not be after the end date.' })

    const error = await requestFile('/trades/export').catch((thrown: unknown) => thrown)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).message).toBe('The start date must not be after the end date.')
  })
})

describe('an expired session', () => {
  it.each(['/holdings', '/auth/sessions', '/auth/sessions/others', '/auth/password'])(
    'is reported when %s requires a new sign-in',
    async (path) => {
      const onExpired = vi.fn()
      setSessionExpiredHandler(onExpired)
      answerWith(401, { detail: 'Sign in to continue.' })

      await failureOf(path)

      expect(onExpired).toHaveBeenCalledOnce()
    },
  )

  it.each(['/auth/login', '/auth/login/verify', '/auth/me'])(
    'is not reported on a 401 from %s',
    async (path) => {
      const onExpired = vi.fn()
      setSessionExpiredHandler(onExpired)
      answerWith(401, { detail: 'Incorrect email or password.' })

      await failureOf(path)

      expect(onExpired).not.toHaveBeenCalled()
    },
  )
})
