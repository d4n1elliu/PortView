import type { CDPSession, Page } from '@playwright/test'

import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })
test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'Playwright needs a Chromium DevTools session to create virtual passkeys.',
)

const email = 'passkeys@example.org'
const disable = 'Turn off two-factor authentication'

async function addDevice(session: CDPSession) {
  return session.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
}

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

async function enterPassword(page: Page, password: string) {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await button(page, 'Sign in').click()
}

async function confirmPassword(page: Page, password: string) {
  await page.getByLabel('Confirm your password').fill(password)
  await button(page, 'Continue').click()
}

async function signOut(page: Page) {
  if ((page.viewportSize()?.width ?? 1440) < 1280) await button(page, 'Menu').click()
  await button(page, 'Sign out').click()
  await expect(page).toHaveURL('/login')
}

async function provision(page: Page, password: string) {
  const session = await page.context().newCDPSession(page)
  await session.send('WebAuthn.enable')
  const device = await addDevice(session)
  await page.goto('/account')
  await enterPassword(page, password)
  await button(page, 'Set up a passkey').click()
  await page.getByLabel('Passkey name').fill('My laptop')
  await confirmPassword(page, password)
  await button(page, 'Create passkey').click()
  const list = page.getByRole('list', { name: 'Recovery codes' }).locator('code')
  await expect(list).toHaveCount(8)
  return { session, device, list }
}

test('a passkey protects a saved destination and recovery codes work once', async ({
  page,
  request,
  stack,
}) => {
  await expect(
    await request.post('/api/auth/login', { data: { email, password: stack.password } }),
  ).toBeOK()
  await page.setViewportSize({ width: 320, height: 720 })
  const { list } = await provision(page, stack.password)
  expect((await request.get('/api/auth/me')).status()).toBe(401)
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  const codes = await list.allTextContents()
  await button(page, 'I’ve saved my codes').click()
  await expect(page.getByText('My laptop', { exact: true })).toBeVisible()
  await expect(list).toHaveCount(0)
  await expectNoHorizontalOverflow(page.locator('html'))
  await signOut(page)

  await page.goto('/cash')
  await enterPassword(page, stack.password)
  await expect(button(page, 'Verify passkey')).toBeVisible()
  expect((await page.request.get('/api/auth/me')).status()).toBe(401)
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await button(page, 'Verify passkey').click()
  await expect(page).toHaveURL('/cash')
  await expect(page.getByText('Initial funding')).toBeVisible()
  await signOut(page)

  async function recover() {
    await enterPassword(page, stack.password)
    await button(page, 'Use a recovery code').click()
    await page.getByLabel('Recovery code', { exact: true }).fill(codes[0])
    await button(page, 'Verify code').click()
  }

  await recover()
  await expect(page.getByRole('heading', { name: 'Save your new recovery code' })).toBeVisible()
  const replacement = await list.innerText()
  expect(codes.includes(replacement)).toBe(false)
  await expectNoHorizontalOverflow(page.locator('html'))
  await button(page, 'Continue').click()
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()
  await signOut(page)
  await recover()
  await expect(page.getByRole('alert')).toContainText('Verification failed')
  expect((await page.request.get('/api/auth/me')).status()).toBe(401)
  await page.goto('/account')
  await enterPassword(page, stack.password)
  await button(page, 'Verify passkey').click()
  await button(page, disable).click()
  await confirmPassword(page, stack.password)
  await button(page, 'Use a recovery code').click()
  await page.getByLabel('Recovery code', { exact: true }).fill(replacement)
  await button(page, disable).click()
  await expect(button(page, 'Set up a passkey')).toBeVisible()
  const events = page.getByRole('list', { name: 'Security events' })
  await expect(events.getByRole('listitem').first()).toContainText(
    'Two-factor authentication turned off',
  )
  await page.getByLabel('Filter security activity').selectOption('recovery_codes')
  await expect(events.getByRole('listitem')).toHaveCount(3)
  await expect(events).toContainText('Sign-in failed')
  await expect(events).toContainText('Signed in')
  expect((await events.innerText()).includes(replacement)).toBe(false)
  expect(stack.backendLogs().includes(replacement)).toBe(false)
})

test('a second device can replace a lost passkey and rotate recovery codes', async ({
  page,
  stack,
}) => {
  const { session, device, list } = await provision(page, stack.password)
  const original = await list.first().innerText()
  await button(page, 'I’ve saved my codes').click()
  await button(page, 'Add passkey').click()
  await page.getByLabel('Passkey name').fill('Phone')
  await confirmPassword(page, stack.password)
  await button(page, 'Verify passkey').click()
  await expect(button(page, 'Create passkey')).toBeVisible()
  await session.send('WebAuthn.removeVirtualAuthenticator', device)
  await addDevice(session)
  await button(page, 'Create passkey').click()
  await button(page, 'Remove My laptop').click()
  await confirmPassword(page, stack.password)
  await button(page, 'Remove passkey').click()
  await expect(page.getByText('Phone', { exact: true })).toBeVisible()
  await expect(button(page, 'Remove Phone')).toHaveCount(0)
  await button(page, 'Replace recovery codes').click()
  await confirmPassword(page, stack.password)
  await button(page, 'Replace codes').click()
  await expect(list).toHaveCount(8)
  expect((await list.allTextContents()).includes(original)).toBe(false)
  await button(page, 'I’ve saved my codes').click()
  await signOut(page)
  await page.goto('/account')
  await enterPassword(page, stack.password)
  await button(page, 'Verify passkey').click()
  await button(page, disable).click()
  await confirmPassword(page, stack.password)
  await button(page, disable).click()
  await expect(button(page, 'Set up a passkey')).toBeVisible()
  await signOut(page)
  await enterPassword(page, stack.password)
  await expect(page).toHaveURL('/dashboard')
})
