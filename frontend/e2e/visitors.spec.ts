import { randomUUID } from 'node:crypto'

import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ reducedMotion: 'reduce', trace: 'off', screenshot: 'off' })

test('a visitor verifies their email before signing in to a new, empty portfolio', async ({
  page,
  stack,
}) => {
  const email = randomUUID() + '@example.org'
  const password = randomUUID()
  await page.goto('/login')
  await page.getByRole('link', { name: 'Create account' }).press('Enter')
  await expect(page).toHaveURL('/create-account')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Create account', exact: true }),
  ).toBeVisible()
  await page.getByLabel('Email').fill(email)
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Send verification link' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  expect((await page.request.get('/api/auth/me')).status()).toBe(401)

  const prefix = stack.url + '/create-account#token='
  await expect.poll(() => stack.inbox('signup')).toContain(prefix)
  const link = stack
    .inbox('signup')
    .split('\n')
    .find((line) => line.startsWith(prefix))!
  await page.goto(link)
  await expect(page).toHaveURL('/create-account')
  await expect(page.getByRole('heading', { name: 'Finish creating your account' })).toBeVisible()
  await page.getByLabel('Display name').fill('New member')
  const terms = page.getByRole('link', { name: /Terms of Use/ })
  await expect(terms).toHaveAttribute('target', '_blank')
  await checkAccessibility(page)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: 'Account created' })).toBeVisible()
  await page.getByRole('link', { name: 'Sign in' }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Welcome to PortView' })).toBeVisible()
  const account = await page.request.get('/api/auth/me')
  expect(await account.json()).toMatchObject({
    role: 'personal',
    name: 'New member',
    ai_enabled: false,
  })
  expect(await (await page.request.get('/api/cash/balances')).json()).toEqual([])
  expect(await (await page.request.get('/api/trades')).json()).toMatchObject({
    total: 0,
    items: [],
  })
  await page.goto('/demo')
  await expect(page.getByRole('heading', { name: 'Demo portfolio' })).toBeVisible()
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(page).toHaveURL('/dashboard')
  expect((await (await page.request.get('/api/auth/me')).json()).email).toBe(email)
})

test('the mobile demo works without API access and never exposes write controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/login')
  const explore = page.getByRole('link', { name: 'Explore demo' })
  await expect(explore).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  const calls: string[] = []
  await page.route('**/api/**', (route) => {
    calls.push(route.request().url())
    return route.abort()
  })
  await explore.press('Enter')
  await expect(page).toHaveURL('/demo')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Demo portfolio' })).toBeFocused()
  await expect(page.getByText('Read-only demo')).toBeVisible()
  await page.getByRole('button', { name: 'Positions', exact: true }).click()
  await page.getByRole('button', { name: '3 months' }).click()
  await expect(
    page.getByRole('img', { name: /Portfolio value in AUD over 3 months/ }),
  ).toBeVisible()
  await page.getByText('View chart data').press('Enter')
  await expect(page.getByRole('table', { name: /Portfolio value in AUD/ })).toContainText('107,420')
  await page.getByRole('button', { name: 'Losers' }).press('Enter')
  await expect(page.getByText('Harbour Bank')).toHaveCount(0)
  await page.getByText('Westgate Stores').click()
  await expect(page.getByText('Retail')).toBeVisible()
  await expect(page.locator('form, input')).toHaveCount(0)
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  const enlarged = await page.addStyleTag({ content: 'html {font-size: 200%}' })
  await expectNoHorizontalOverflow(page.locator('html'))
  await expectNoHorizontalOverflow(page.getByRole('list', { name: 'AUD share of portfolio value' }))
  await enlarged.evaluate((element) => element.remove())
  expect(calls).toEqual([])
  await page.unroute('**/api/**')
  await page.getByRole('link', { name: 'Create account' }).click()
  await expect(page.getByRole('button', { name: 'Send verification link' })).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  expect((await page.request.get('/api/auth/me')).status()).toBe(401)
})
