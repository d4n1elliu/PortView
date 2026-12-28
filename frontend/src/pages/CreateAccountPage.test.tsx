// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import App from '../App'
import { ROUTES } from '../routes'

const email = 'person@example.org'
const token = 't'.repeat(43)
const link = ROUTES.createAccount + '#token=' + token

function visit(path: string, status: number, detail = '') {
  window.history.replaceState(null, '', path)
  const post = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ detail }, { status }),
  )
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/me')) return Promise.resolve(Response.json({}, { status: 401 }))
    return post(url, init)
  })
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  return post
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

it('offers both visitor options and requests verification with only the email', async () => {
  const post = visit(ROUTES.login, 202)
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: email } })
  expect(screen.getByRole('link', { name: 'Explore demo' }).getAttribute('href')).toBe('/demo')
  fireEvent.click(screen.getByRole('link', { name: 'Create account' }))
  const send = await screen.findByRole('button', { name: 'Send verification link' })
  expect(screen.getByLabelText('Email')).toHaveProperty('value', email)
  expect(screen.queryByLabelText('Password')).toBeNull()
  expect(window.location.href).not.toContain(email)
  fireEvent.click(send)
  expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeTruthy()
  expect(post).toHaveBeenCalledTimes(1)
  expect(post).toHaveBeenCalledWith(
    expect.stringMatching(/\/auth\/register$/),
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Request another link' }))
  expect(screen.getByLabelText('Email')).toHaveProperty('value', email)
})

it('keeps demo access available when mail is unavailable', async () => {
  visit(ROUTES.createAccount, 503, 'Account creation is unavailable.')
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: email } })
  fireEvent.click(screen.getByRole('button', { name: 'Send verification link' }))
  expect((await screen.findByRole('alert')).textContent).toContain('unavailable')
  expect(screen.queryByText('Check your email')).toBeNull()
  expect(screen.getByRole('link', { name: 'Explore demo' })).toBeTruthy()
})

async function submit(confirmation: string, password: string) {
  fireEvent.change(await screen.findByLabelText('Display name'), { target: { value: ' Sam ' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: confirmation } })
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
}

it('strips the verification fragment and waits for matching passwords before creating the account', async () => {
  const post = visit(link, 201)
  const password = crypto.randomUUID()
  await submit('different', password)
  expect(window.location.hash).toBe('')
  expect(JSON.stringify(window.history.state)).not.toContain(token)
  expect(screen.getByRole('alert').textContent).toContain('do not match')
  expect(post).not.toHaveBeenCalled()
  await submit(password, password)
  expect(await screen.findByRole('heading', { name: 'Account created' })).toBeTruthy()
  expect(post).toHaveBeenCalledTimes(1)
  expect(post.mock.calls[0][0]).toMatch(/\/auth\/register\/complete$/)
  expect(JSON.parse(String(post.mock.calls[0][1].body))).toEqual({ token, name: 'Sam', password })
  expect(screen.queryByLabelText('Password')).toBeNull()
  expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login')
})

it('recovers from an expired link without resubmitting credentials', async () => {
  const post = visit(link, 400, 'This verification link has expired.')
  const password = crypto.randomUUID()
  await submit(password, password)
  expect((await screen.findByRole('alert')).textContent).toContain('expired')
  fireEvent.click(screen.getByRole('button', { name: 'Request a new link' }))
  expect(await screen.findByLabelText('Email')).toBeTruthy()
  expect(screen.queryByLabelText('Password')).toBeNull()
  expect(post).toHaveBeenCalledTimes(1)
})

it('discards an incomplete link before showing the new request action', async () => {
  const post = visit(ROUTES.createAccount + '#token=invalid', 400)
  expect((await screen.findByRole('alert')).textContent).toContain('incomplete')
  expect(window.location.hash).toBe('')
  expect(post).not.toHaveBeenCalled()
})
