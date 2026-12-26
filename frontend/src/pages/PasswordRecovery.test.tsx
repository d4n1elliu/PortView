// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '../App'
import { ROUTES } from '../routes'

const token = 'a'.repeat(43)
const resetLink = `${ROUTES.resetPassword}#token=${token}`
const password = 'new test password'

function renderAt(path: string, status = 204, detail = '') {
  window.history.replaceState(null, '', path)
  const post = vi.fn(async (_url: string, _init: RequestInit) =>
    status === 204 ? new Response(null, { status }) : Response.json({ detail }, { status }),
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
  window.history.replaceState(null, '', '/')
})

async function submitPassword(confirmation = password) {
  fireEvent.change(await screen.findByLabelText('New password'), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('Confirm new password'), {
    target: { value: confirmation },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Reset password' }))
}

describe('Password recovery', () => {
  it('carries the email from sign-in and gives the same guidance for any accepted address', async () => {
    const post = renderAt(ROUTES.login, 202)
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'person@example.com' },
    })
    fireEvent.click(screen.getByRole('link', { name: 'Forgot password?' }))
    const send = await screen.findByRole('button', { name: 'Send reset link' })
    expect(screen.getByLabelText('Email')).toHaveProperty('value', 'person@example.com')
    expect(window.location.href).not.toContain('person')
    fireEvent.click(send)
    expect(await screen.findByText('Check your email')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('If this account allows')
    expect(post).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/forgot-password$/),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'person@example.com' }),
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Request another link' }))
    expect(screen.getByLabelText('Email')).toHaveProperty('value', 'person@example.com')
  })

  it('shows an unavailable service instead of claiming an email was sent', async () => {
    renderAt(ROUTES.forgotPassword, 503, 'Password recovery is unavailable.')
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'person@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect((await screen.findByRole('alert')).textContent).toContain('unavailable')
    expect(screen.queryByText('Check your email')).toBeNull()
  })

  it('clears the fragment, checks confirmation and submits only after explicit confirmation', async () => {
    const post = renderAt(resetLink)
    await submitPassword('different')
    expect(screen.getByRole('alert').textContent).toContain('do not match')
    expect(window.location.hash).toBe('')
    expect(JSON.stringify(window.history.state)).not.toContain(token)
    expect(post).not.toHaveBeenCalled()
    await submitPassword()
    expect(await screen.findByText('Password updated')).toBeTruthy()
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/reset-password$/),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ token, new_password: password }),
      }),
    )
    fireEvent.click(screen.getByRole('link', { name: 'Back to sign in' }))
    expect(await screen.findByLabelText('Email')).toBeTruthy()
  })

  it('clears the success screen when an email link is reopened in the same tab', async () => {
    const post = renderAt(resetLink)
    await submitPassword()
    expect(await screen.findByText('Password updated')).toBeTruthy()
    act(() => {
      window.history.pushState(null, '', resetLink)
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(await screen.findByLabelText('New password')).toHaveProperty('value', '')
    expect(window.location.hash).toBe('')
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('offers a new link when the original is expired or already used', async () => {
    renderAt(resetLink, 400, 'This password reset link is invalid or has expired.')
    await submitPassword()
    expect((await screen.findByRole('alert')).textContent).toContain('expired')
    expect(screen.queryByLabelText('New password')).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Request a new link' }))
    expect(await screen.findByLabelText('Email')).toBeTruthy()
  })

  it('does not submit an incomplete link', async () => {
    const post = renderAt(ROUTES.resetPassword + '#token=broken')
    expect((await screen.findByRole('alert')).textContent).toContain('incomplete')
    await waitFor(() => expect(window.location.hash).toBe(''))
    expect(post).not.toHaveBeenCalled()
  })
})
