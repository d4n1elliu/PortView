// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { LibraryPage } from '../api/research'
import { PAGE_SIZE } from '../config'
import { AuthContext } from '../lib/auth'
import ResearchPage from './ResearchPage'

const item = {
  id: 12,
  ticker: 'BHP',
  title: 'Quarterly outlook',
  file_name: 'outlook.pdf',
  document_date: '2026-10-01',
  created_at: '2026-10-12T12:33:00Z',
  uploaded_by: 'Analyst',
  chunk_count: 2,
  match_position: null,
  excerpt: null,
}

const results: LibraryPage = {
  items: [item],
  limit: PAGE_SIZE,
  offset: 0,
  total: 1,
  tickers: ['BHP', 'CBA'],
  formats: { all: 1, pdf: 1, md: 0, txt: 0 },
}

function openLibrary(
  path = '/research',
  answer: (params: URLSearchParams) => Response | Promise<Response> = () => Response.json(results),
) {
  const fetch = vi.fn(async (url: string, _init: RequestInit) =>
    answer(new URL(url, window.location.origin).searchParams),
  )
  vi.stubGlobal('fetch', fetch)
  const user = {
    name: 'Demo',
    email: 'pm@example.com',
    role: 'portfolio_manager' as const,
    permissions: [],
    ai_enabled: true,
  }
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext
        value={{
          state: { status: 'signedIn', user },
          signIn: vi.fn(),
          signOut: vi.fn(),
          resetPassword: vi.fn(),
        }}
      >
        <Link to="/research">Open library</Link>
        <ResearchPage />
      </AuthContext>
    </MemoryRouter>,
  )
  return fetch
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('pages on the server, keeps the page across layouts and resets it on a filter change', async () => {
  const fetch = openLibrary('/research?sort=title&order=asc', (params) => {
    const offset = Number(params.get('offset'))
    return Response.json({
      ...results,
      offset,
      total: PAGE_SIZE + 1,
      items: [{ ...item, title: offset ? 'Second page' : 'First page' }],
    })
  })
  await screen.findByText('First page')
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findByText('Second page')
  expect(document.activeElement?.id).toBe('library-heading')
  expect(fetch.mock.calls[1][0]).toContain('offset=' + PAGE_SIZE)
  fireEvent.click(screen.getByRole('button', { name: 'Cards' }))
  await screen.findByRole('list', { name: 'Research documents' })
  expect(fetch).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'PDF 1 document' }))
  await screen.findByText('First page')
  expect(fetch.mock.calls[2][0]).toContain(
    'format=pdf&sort=title&order=asc&limit=' + PAGE_SIZE + '&offset=0',
  )
  expect(fetch.mock.calls[2][0]).not.toContain('layout')
})

it('avoids requests for reversed dates and lets readers recover', async () => {
  const fetch = openLibrary('/research?date_from=2026-12-01&date_to=2026-01-01')
  expect((await screen.findByRole('alert')).textContent).toContain('start date')
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-31' } })
  await screen.findByText(item.title)
  expect(fetch.mock.calls[0][0]).toContain('date_from=2026-12-01&date_to=2026-12-31')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('cancels superseded requests and retains readable results while waiting', async () => {
  const fetch = openLibrary('/research', (params) =>
    params.get('ticker') === 'BHP'
      ? new Promise<Response>(() => {})
      : Response.json({
          ...results,
          items: [{ ...item, title: params.get('ticker') ?? item.title }],
        }),
  )
  await screen.findByText(item.title)
  const select = screen.getByLabelText('Ticker')
  fireEvent.change(select, { target: { value: 'BHP' } })
  await screen.findByText('Updating…')
  expect(screen.getByText(item.title)).toBeTruthy()
  fireEvent.change(select, { target: { value: 'CBA' } })
  await screen.findByRole('link', { name: 'CBA' })
  expect(fetch.mock.calls[1][1].signal?.aborted).toBe(true)
  expect(screen.queryByText('Updating…')).toBeNull()
})

it('retains filters on retry and clears the query when reopening Research', async () => {
  let fail = true
  const fetch = openLibrary('/research?q=costs&ticker=BHP', () =>
    fail ? Response.json({ detail: 'Try later' }, { status: 503 }) : Response.json(results),
  )
  await screen.findByRole('alert')
  fail = false
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByText(item.title)
  expect(fetch.mock.calls[0][0]).toBe(fetch.mock.calls[1][0])
  fireEvent.click(screen.getByRole('link', { name: 'Open library' }))
  await waitFor(() => expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(''))
  await screen.findByText(item.title)
  expect(fetch.mock.calls[2][0]).not.toContain('ticker=')
})

it('distinguishes an empty library from an empty search and keeps read-only accounts out of upload controls', async () => {
  const fetch = openLibrary('/research', () =>
    Response.json({ ...results, items: [], tickers: [], total: 0 }),
  )
  await screen.findByText('No research has been uploaded yet.')
  expect(screen.queryByRole('button', { name: 'Upload research' })).toBeNull()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'iron ore' } })
  fireEvent.submit(screen.getByRole('search'))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  expect(fetch.mock.calls[1][0]).toContain('q=iron+ore')
  expect(screen.getByText('No documents match these filters.')).toBeTruthy()
})
