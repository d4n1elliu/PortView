import { randomUUID } from 'node:crypto'
import { expect, test } from './fixtures.ts'

test('a failed session check shows the API reference and retries the original page', async ({
  page,
  signIn,
  stack,
}) => {
  await page.goto('/cash')
  await signIn()
  await expect(page.getByText('Initial funding')).toBeVisible()
  await page.route(
    '**/api/auth/me',
    async (route) => {
      const url = new URL('/api/e2e/failure', route.request().url())
      await route.continue({ url: url.href })
    },
    { times: 1 },
  )
  const failed = page.waitForResponse((response) => response.status() === 500)
  await page.reload()
  const response = await failed
  const reference = response.headers()['x-request-id']
  expect(reference).toMatch(/^[a-f0-9]{32}$/)
  expect((await response.json()).request_id).toBe(reference)
  await expect(page.getByRole('alert')).toContainText(`Reference ${reference}`)
  await expect(page.getByRole('alert')).not.toContainText('Private test details')
  await expect(() => {
    const logs = stack.backendLogs()
    const entry = logs.split('\n').find((line) => line.includes(reference))
    expect(logs.includes('Private test details')).toBe(false)
    expect(entry).toBeDefined()
    expect(JSON.parse(entry!)).toMatchObject({
      event: 'request_failed',
      request_id: reference,
      status: 500,
      error_type: 'RuntimeError',
      route: '/e2e/failure',
    })
  }).toPass({ timeout: 5000 })
  await expect(page).toHaveURL('/cash')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Initial funding')).toBeVisible()
  await expect(page).toHaveURL('/cash')
})

test('sign-in restores the saved report and sign-out ends the session', async ({
  page,
  signIn,
}) => {
  const report = '/reports?frequency=monthly&on=2025-02-14'
  await page.goto(report)
  await expect(page.getByText('Sign in to view Portfolio reports.')).toBeVisible()
  await signIn()
  await expect(page).toHaveURL(report)
  await expect(page.getByLabel('Month containing')).toHaveValue('2025-02-28')
  await expect(page.getByRole('heading', { name: 'AUD portfolio' })).toBeVisible()

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL('/login')
  expect((await page.request.get('/api/auth/me')).status()).toBe(401)
  await page.goto(report)
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
})

test('a reset link works once and signs out other sessions', async ({
  page,
  request,
  signIn,
  stack,
}) => {
  const email = 'pm@example.com'
  const login = await request.post('/api/auth/login', {
    data: { email, password: stack.password },
  })
  await expect(login).toBeOK()
  await expect(await request.get('/api/auth/me')).toBeOK()
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await expect(page.getByLabel('Email')).toHaveValue(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

  const prefix = stack.url + '/reset-password#token='
  await expect.poll(stack.inbox).toContain(prefix)
  const link = stack
    .inbox()
    .split('\n')
    .find((line) => line.startsWith(prefix))!
  const password = randomUUID()

  async function submitReset() {
    await page.goto(link)
    await expect(page).toHaveURL('/reset-password')
    await page.getByLabel('New password', { exact: true }).fill(password)
    await page.getByLabel('Confirm new password').fill(password)
    await page.getByRole('button', { name: 'Reset password' }).click()
  }

  await submitReset()
  await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible()
  expect((await request.get('/api/auth/me')).status()).toBe(401)
  await submitReset()
  await expect(page.getByRole('alert')).toContainText('invalid or has expired')
  await page.getByRole('link', { name: 'Back to sign in' }).click()
  await page.getByLabel('Email').fill(email)
  const field = page.getByLabel('Password', { exact: true })
  await field.fill(stack.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toContainText('Incorrect email or password')
  await expect(field).toHaveValue('')
  await signIn('pm', password)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
})

test('analysts can view the ledger but cannot change cash or export trades', async ({
  page,
  signIn,
}) => {
  await page.goto('/trades')
  await signIn('analyst')
  await expect(page.getByRole('link', { name: 'BHP', exact: true })).toBeVisible()
  await expect(page.getByLabel('CSV file')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0)
  expect((await page.request.get('/api/trades/export')).status()).toBe(403)

  await page.getByRole('link', { name: 'Cash', exact: true }).click()
  await expect(page.getByText('Initial funding')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Record transfer' })).toHaveCount(0)
  const response = await page.request.post('/api/cash', {
    data: { kind: 'deposit', effective_date: '2025-02-05', amount: '100', currency: 'AUD' },
  })
  expect(response.status()).toBe(403)
})
