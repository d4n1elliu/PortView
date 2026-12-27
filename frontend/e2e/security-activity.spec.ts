import { randomUUID } from 'node:crypto'

import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

test('a personal account can review recent sign-ins and end an unfamiliar session', async ({
  page,
  request,
  stack,
}) => {
  const email = 'activity@example.org'
  const data = { email, password: stack.password }
  const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Firefox/130.0' }
  for (let i = 0; i < 2; i++) {
    await expect(await request.post('/api/auth/login', { data, headers })).toBeOK()
    await expect(await request.post('/api/auth/logout')).toBeOK()
  }
  await expect(await request.post('/api/auth/login', { data, headers })).toBeOK()

  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/account')
  await page.getByLabel('Email', { exact: true }).fill(email)
  const password = page.getByLabel('Password', { exact: true })
  const login = page.getByRole('button', { name: 'Sign in', exact: true })
  await password.fill(randomUUID())
  await login.click()
  await expect(page.getByRole('alert')).toContainText('Incorrect email or password')
  await password.fill(stack.password)
  await login.click()

  const events = page.getByRole('list', { name: 'Security events' })
  const rows = events.getByRole('listitem')
  const filter = page.getByLabel('Filter security activity')
  await expect(rows).toHaveCount(5)
  await expect(rows.first()).toContainText('New browser')
  await expect(rows.nth(1)).toContainText('Sign-in failed')
  await expect(events.getByText('New browser')).toHaveCount(1)
  await page.getByText('Why is a browser marked as new?').click()
  await expect(page.getByText(/PortView uses a cookie/)).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(rows).toHaveCount(2)
  await expect(rows.last()).toContainText('Firefox on Windows')
  await expect(rows.last()).toContainText('New browser')
  await expect(filter).toBeFocused()
  await filter.selectOption('failed_sign_ins')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Sign-in failed')
  await expectNoHorizontalOverflow(page.locator('html'))

  await page.getByRole('button', { name: /^Sign out of Firefox on Windows/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click()
  await expect(rows.first()).toContainText('Signed out of 1 other session')
  await expect(filter).toHaveValue('')
  expect((await request.get('/api/auth/security-activity')).status()).toBe(401)
  await expect(await page.request.get('/api/auth/security-activity')).toBeOK()
  await filter.selectOption('sessions')
  await expect(rows).toHaveCount(3)
  await expectNoHorizontalOverflow(page.locator('html'))
})
