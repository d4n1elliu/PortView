// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import PasskeySettings from './PasskeySettings'

const browser = vi.hoisted(() => ({
  browserSupportsWebAuthn: vi.fn(() => true),
  startRegistration: vi.fn(),
  startAuthentication: vi.fn(),
}))
vi.mock('@simplewebauthn/browser', () => browser)

const empty = { can_manage: true, passkeys: [], recovery_codes_remaining: 0 }
const laptop = {
  reference: crypto.randomUUID(),
  label: 'Laptop',
  created_at: '2026-05-10T02:00:00Z',
  last_used_at: null,
}
const enabled = { ...empty, passkeys: [laptop], recovery_codes_remaining: 8 }
const auth = {
  challenge_id: crypto.randomUUID(),
  authentication_options: { challenge: crypto.randomUUID() },
}
const registration = {
  challenge_id: crypto.randomUUID(),
  registration_options: { challenge: crypto.randomUUID() },
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function show(initial: Response) {
  const changed = vi.fn()
  const fetch = vi.fn().mockResolvedValueOnce(initial)
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('fetch', fetch)
  render(<PasskeySettings onChanged={changed} />)
  return { changed, fetch }
}

function button(name: string) {
  return screen.findByRole('button', { name })
}

async function confirm() {
  const password = crypto.randomUUID()
  fireEvent.change(screen.getByLabelText('Confirm your password'), { target: { value: password } })
  fireEvent.click(await button('Continue'))
  return password
}

it('hides passkeys for shared accounts and retries a failed check', async () => {
  const { fetch } = show(Response.json({ detail: 'Try later' }, { status: 503 }))
  fetch.mockResolvedValueOnce(Response.json({ ...empty, can_manage: false }))
  expect((await screen.findByRole('alert')).textContent).toContain('Try later')
  fireEvent.click(await button('Try again'))
  await waitFor(() => expect(screen.queryByText('Two-factor authentication')).toBeNull())
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('keeps the password out of the registration, shows codes once and refreshes sessions', async () => {
  const { changed, fetch } = show(Response.json(empty))
  const codes = [crypto.randomUUID(), crypto.randomUUID()]
  const credential = { id: crypto.randomUUID() }
  browser.startRegistration.mockResolvedValueOnce(credential)
  fetch
    .mockResolvedValueOnce(Response.json(registration))
    .mockResolvedValueOnce(Response.json({ recovery_codes: codes }))
    .mockResolvedValueOnce(Response.json(enabled))
  fireEvent.click(await button('Set up a passkey'))
  fireEvent.change(screen.getByLabelText('Passkey name'), { target: { value: '  Laptop ' } })
  const password = await confirm()
  fireEvent.click(await button('Create passkey'))
  expect(await screen.findByText(codes[0])).toBeTruthy()
  expect(browser.startRegistration).toHaveBeenCalledWith({
    optionsJSON: registration.registration_options,
  })
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    current_password: password,
    action: 'add',
  })
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
    label: 'Laptop',
    challenge_id: registration.challenge_id,
    credential,
  })
  expect(changed).toHaveBeenCalledOnce()
  expect(localStorage.length).toBe(0)
  expect(sessionStorage.length).toBe(0)
  fireEvent.click(await button('I’ve saved my codes'))
  expect(await screen.findByText(laptop.label)).toBeTruthy()
  expect(screen.queryByText(codes[0])).toBeNull()
  expect(screen.queryByRole('button', { name: 'Remove Laptop' })).toBeNull()
})

it('offers another device after duplicate registration and lets the user cancel', async () => {
  const { changed, fetch } = show(Response.json(empty))
  fetch.mockResolvedValueOnce(Response.json(registration))
  browser.startRegistration.mockRejectedValueOnce(
    new DOMException('Private details', 'InvalidStateError'),
  )
  fireEvent.click(await button('Set up a passkey'))
  fireEvent.change(screen.getByLabelText('Passkey name'), { target: { value: 'Laptop' } })
  await confirm()
  fireEvent.click(await button('Create passkey'))
  expect((await screen.findByRole('alert')).textContent).toContain('Try another device')
  fireEvent.click(await button('Cancel'))
  expect(await button('Set up a passkey')).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(changed).not.toHaveBeenCalled()
})

it('requires verification before removing a specific passkey and clears expired attempts', async () => {
  const phone = { ...laptop, reference: crypto.randomUUID(), label: 'Phone' }
  const { changed, fetch } = show(Response.json({ ...enabled, passkeys: [laptop, phone] }))
  fetch
    .mockResolvedValueOnce(Response.json(auth))
    .mockResolvedValueOnce(Response.json({ detail: 'This change expired.' }, { status: 410 }))
  browser.startAuthentication.mockResolvedValueOnce({ id: crypto.randomUUID() })
  fireEvent.click(await button('Remove Phone'))
  await confirm()
  fireEvent.click(await button('Remove passkey'))
  expect((await screen.findByRole('alert')).textContent).toContain('This change expired')
  expect(screen.getByLabelText('Confirm your password')).toHaveProperty('value', '')
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
    action: 'remove',
    reference: phone.reference,
  })
  expect(changed).not.toHaveBeenCalled()
})

it('can turn off two-factor authentication with a saved code on an unsupported device', async () => {
  const { changed, fetch } = show(Response.json(enabled))
  vi.stubGlobal('isSecureContext', false)
  fetch
    .mockResolvedValueOnce(Response.json(auth))
    .mockResolvedValueOnce(Response.json({ recovery_codes: [] }))
    .mockResolvedValueOnce(Response.json(empty))
  const disable = 'Turn off two-factor authentication'
  fireEvent.click(await button(disable))
  await confirm()
  const code = crypto.randomUUID()
  fireEvent.change(await screen.findByLabelText('Recovery code'), { target: { value: code } })
  fireEvent.click(await button(disable))
  expect(await screen.findByText(/authentication turned off/)).toBeTruthy()
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
    challenge_id: auth.challenge_id,
    recovery_code: code,
  })
  expect(changed).toHaveBeenCalledOnce()
  expect(browser.startAuthentication).not.toHaveBeenCalled()
})
