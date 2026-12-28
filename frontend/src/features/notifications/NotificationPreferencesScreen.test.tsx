// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import NotificationPreferencesScreen from './NotificationPreferencesScreen'
import type { NotificationPreferences } from './api'
import { NotificationContext } from './useNotifications'

const until = '2027-02-01T07:00:00Z'
const defaults: NotificationPreferences = { can_manage: true, muted: [] }
const paused: NotificationPreferences = {
  can_manage: true,
  muted: [
    { category: 'health', muted_until: until },
    { category: 'reports', muted_until: null },
  ],
}

function show(...responses: Response[]) {
  const refresh = vi.fn()
  const request = vi.fn(async (_url: string, _init: RequestInit) => {
    const next = responses.shift()
    if (!next) throw new Error('Unexpected request')
    return next
  })
  vi.stubGlobal('fetch', request)
  render(
    <MemoryRouter>
      <NotificationContext value={{ counts: null, refresh }}>
        <NotificationPreferencesScreen email="owner@example.org" />
      </NotificationContext>
    </MemoryRouter>,
  )
  return { request, refresh }
}

const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save preferences' })
const category = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name })
const choose = (name: string, value: string) =>
  fireEvent.change(category(name), { target: { value } })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('saves just the edited categories, refreshes the badge and leaves email settings alone', async () => {
  const { request, refresh } = show(Response.json(defaults), Response.json(paused))
  await screen.findByText('Always on')
  expect(screen.getAllByRole('combobox')).toHaveLength(3)
  expect(screen.getByText('All categories on')).toBeTruthy()
  expect(screen.queryByRole('combobox', { name: 'Account security' })).toBeNull()
  expect(save().disabled).toBe(true)
  choose('Portfolio health', 'pause_8h')
  expect(screen.getByText('Unsaved changes')).toBeTruthy()
  choose('Reports', 'mute')
  choose('Watchlist', 'pause_1h')
  choose('Watchlist', 'resume')
  expect(request).toHaveBeenCalledTimes(1)
  fireEvent.click(save())
  await screen.findByText('Bell preferences saved.')
  expect(screen.getByText('1 of 3 categories on')).toBeTruthy()
  expect(screen.queryByText('Unsaved changes')).toBeNull()
  expect(category('Portfolio health').value).toBe('paused')
  expect(category('Reports').value).toBe('mute')
  expect(screen.getByText(/Paused until/).querySelector('time')?.dateTime).toBe(until)
  expect(save().disabled).toBe(true)
  expect(refresh).toHaveBeenCalledOnce()
  expect(request).toHaveBeenCalledTimes(2)
  expect(request.mock.calls.every(([url]) => url.endsWith('/notifications/preferences'))).toBe(true)
  const [, init] = request.mock.calls[1]
  expect(init.method).toBe('PATCH')
  expect(JSON.parse(String(init.body))).toEqual({
    changes: { health: 'pause_8h', reports: 'mute' },
  })
})

it('stages resuming every muted category, supports discard, and submits only after confirmation', async () => {
  const { request } = show(Response.json(paused), Response.json(defaults))
  const showAll = await screen.findByRole('button', { name: 'Show all in bell' })
  choose('Portfolio health', 'pause_24h')
  choose('Portfolio health', 'paused')
  expect(save().disabled).toBe(true)
  fireEvent.click(showAll)
  expect(category('Portfolio health').value).toBe('resume')
  expect(category('Reports').value).toBe('resume')
  expect(screen.queryByText(/Paused until/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(category('Portfolio health').value).toBe('paused')
  expect(category('Reports').value).toBe('mute')
  expect(request).toHaveBeenCalledTimes(1)
  fireEvent.click(showAll)
  fireEvent.click(save())
  await screen.findByText('Bell preferences saved.')
  expect(screen.queryByText('Show all in bell')).toBeNull()
  expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({
    changes: { health: 'resume', reports: 'resume' },
  })
})

it('retains an unsaved selection after a failed request and retries the same changes', async () => {
  const { refresh, request } = show(
    Response.json(defaults),
    Response.json({ detail: 'Try saving later.' }, { status: 503 }),
    Response.json({ can_manage: true, muted: [{ category: 'watchlist', muted_until: null }] }),
  )
  await screen.findByText('Always on')
  choose('Watchlist', 'mute')
  fireEvent.click(save())
  expect((await screen.findByRole('alert')).textContent).toBe('Try saving later.')
  expect(category('Watchlist').value).toBe('mute')
  expect(refresh).not.toHaveBeenCalled()
  fireEvent.click(save())
  await screen.findByText('Bell preferences saved.')
  expect(request.mock.calls[1][1].body).toBe(request.mock.calls[2][1].body)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(refresh).toHaveBeenCalledOnce()
})

it('replaces a saved pause on focus when another session resumes it', async () => {
  const { request } = show(Response.json(defaults), Response.json(paused), Response.json(defaults))
  await screen.findByText('Always on')
  choose('Portfolio health', 'pause_1h')
  fireEvent.click(save())
  await screen.findByText('Bell preferences saved.')
  expect(category('Portfolio health').value).toBe('paused')
  fireEvent.focus(window)
  await waitFor(() => expect(category('Portfolio health').value).toBe('resume'))
  expect(screen.queryByText('Bell preferences saved.')).toBeNull()
  expect(request).toHaveBeenCalledTimes(3)
})

it('refreshes expired pauses without losing edits in another category', async () => {
  const { request } = show(Response.json(paused), Response.json(defaults))
  await screen.findByText(/Paused until/)
  choose('Watchlist', 'pause_24h')
  fireEvent.focus(window)
  await waitFor(() => expect(category('Portfolio health').value).toBe('resume'))
  expect(category('Reports').value).toBe('resume')
  expect(category('Watchlist').value).toBe('pause_24h')
  expect(save().disabled).toBe(false)
  expect(request).toHaveBeenCalledTimes(2)
})

it('can retry loading and does not offer bell controls for a shared account', async () => {
  const { request } = show(
    new Response(null, { status: 503 }),
    Response.json({ can_manage: false, muted: [] }),
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  await screen.findByText(/only available on personal accounts/)
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(screen.queryByText('Save preferences')).toBeNull()
  expect(screen.getByRole('link', { name: 'Back to notifications' }).getAttribute('href')).toBe(
    '/notifications',
  )
  expect(request.mock.calls.every(([, init]) => !init.method)).toBe(true)
})
