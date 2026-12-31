import { randomUUID } from 'node:crypto'

import {
  checkAccessibility,
  expectIntactAmount,
  expectNoHorizontalOverflow,
} from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ reducedMotion: 'reduce', trace: 'off', screenshot: 'off' })

test('public chart motion yields to keyboard inspection and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const preview = page.getByRole('region', { name: 'Interactive demo portfolio' })
  const line = preview.locator('svg')
  await expect(line).not.toHaveCSS('animation-name', 'none')
  await preview.getByRole('button', { name: /6 months/ }).press('Enter')
  const slider = preview.getByRole('slider')
  await slider.press('Home')
  await expect(slider).toHaveAttribute('aria-valuetext', /31 Dec 2025.*104,250/)
  await expect(line).toHaveCSS('clip-path', 'none')
  await slider.press('Escape')
  await expect(line).toHaveCSS('animation-name', 'none')

  await page.getByRole('link', { name: 'Explore demo' }).press('Enter')
  const mix = page.getByRole('region', { name: 'Portfolio summary' })
  const ring = mix.locator('circle').first()
  await expect(ring).not.toHaveCSS('animation-name', 'none')
  await mix.getByRole('button', { name: 'Positions' }).press('Enter')
  await expect(mix.getByRole('listitem')).toHaveCount(6)
  await expect(mix.getByRole('list')).toContainText('HBR $29,440.00 27.4%')
  const positions = page.getByRole('list', { name: 'Demo holdings' })
  const bank = positions.getByRole('listitem').filter({ hasText: 'Harbour Bank' })
  await expect(bank).toContainText('27.4%')
  await expect(bank).toContainText('+15.0%')
  await checkAccessibility(page)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(ring).toHaveCSS('animation-name', 'none')
  await page.getByRole('button', { name: 'Losers' }).press('Enter')
  await expect(positions.getByRole('listitem')).toHaveCount(2)
  await expect(positions).toContainText('-7.2%')
  await page.getByRole('link', { name: 'PortView home' }).press('Enter')
  await preview.getByRole('button', { name: /3 months/ }).press('Enter')
  await expect(line).toHaveCSS('animation-name', 'none')
  await expect(preview.getByRole('status')).toContainText('+$3,370.00')
})

test('the public homepage works with a keyboard even when the API is offline', async ({
  page,
  tabKey,
}) => {
  const paths: string[] = []
  await page.route('**/api/**', (route) => {
    paths.push(new URL(route.request().url()).pathname)
    return route.abort()
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('See what drives your returns.')
  await page.keyboard.press(tabKey)
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await page.keyboard.press(tabKey)
  await expect(page.getByRole('link', { name: 'Explore demo' })).toBeFocused()
  await expect(page.getByRole('link', { name: 'View on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/d4n1elliu/PortView',
  )
  await page.getByRole('link', { name: 'Features', exact: true }).press('Enter')
  await expect(page.getByRole('region', { name: 'Portfolio features' })).toBeFocused()
  await page.getByRole('link', { name: 'FAQ' }).press('Enter')
  await page.getByText('Where do the prices come from?').press('Enter')
  await expect(page.getByText(/daily closing prices/)).toBeVisible()
  await checkAccessibility(page)

  await page.getByRole('link', { name: 'PortView home' }).press('Enter')
  await expect(page).toHaveURL('/')
  const period = page.getByRole('button', { name: /3 months/ })
  await period.press('Enter')
  await expect(period).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('status')).toContainText('+$3,370.00')
  const chart = page.getByRole('slider', { name: 'Demo portfolio value by date' })
  await chart.press('Home')
  await expect(chart).toHaveAttribute('aria-valuetext', /31 Mar 2026.*104,050/)
  await chart.press('ArrowRight')
  await expect(chart).toHaveAttribute('aria-valuetext', /15 Apr 2026.*105,390/)
  await chart.press('Escape')
  await expect(chart).toHaveAttribute('aria-valuetext', /107,420/)

  for (const width of [1920, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    await expectNoHorizontalOverflow(page.locator('html'))
    await expectIntactAmount(page.getByText('$100,920.00', { exact: true }))
    await expectIntactAmount(page.getByText('$6,500.00', { exact: true }))
  }
  await checkAccessibility(page)
  const enlarged = await page.addStyleTag({ content: 'html { font-size: 200% }' })
  await expectNoHorizontalOverflow(page.locator('html'))
  await enlarged.evaluate((node) => node.remove())
  await page.getByRole('link', { name: 'Explore demo' }).press('Enter')
  await expect(page).toHaveURL('/demo')
  await expect(page.getByRole('heading', { name: 'Demo portfolio' })).toBeFocused()
  expect(paths).toEqual(['/api/auth/me'])
  await page.getByRole('link', { name: 'PortView home' }).press('Enter')
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('link', { name: 'Explore demo' })).toBeVisible()
})

test('a visitor verifies their email before signing in to a new, empty portfolio', async ({
  page,
  stack,
}) => {
  const email = randomUUID() + '@example.org'
  const password = randomUUID()
  await page.goto('/')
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

  await page.goto(await stack.emailLink(email, 'create-account'))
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
  const welcome = page.getByRole('region', { name: 'Welcome to PortView' })
  await expect(welcome.getByRole('link', { name: 'Open setup guide' })).toBeInViewport({ ratio: 1 })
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
  await expect(page.getByRole('button', { name: 'Jump to holdings' })).toBeHidden()
  await page.getByRole('link', { name: 'Sign in' }).click()
  await expect(page).toHaveURL('/dashboard')
  expect((await (await page.request.get('/api/auth/me')).json()).email).toBe(email)
})

test('two personal accounts keep their email links, deposits and sessions separate', async ({
  browser,
  page,
  request,
  stack,
}) => {
  const other = await browser.newPage({ baseURL: stack.url })
  const members = [
    { page, email: randomUUID() + '@example.org', amount: '125.00' },
    { page: other, email: randomUUID() + '@example.org', amount: '250.00' },
  ]
  try {
    // Request both links before reading either mailbox.
    for (const { email } of members) {
      await expect(await request.post('/api/auth/register', { data: { email } })).toBeOK()
    }
    for (const { page: member, email, amount } of members) {
      const link = await stack.emailLink(email, 'create-account')
      const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token')
      const password = randomUUID()
      const created = await member.request.post('/api/auth/register/complete', {
        data: { token, name: 'New member', password },
      })
      expect(created.status()).toBe(201)
      await expect(
        await member.request.post('/api/auth/login', { data: { email, password } }),
      ).toBeOK()
      const transfer = await member.request.post('/api/cash', {
        data: { kind: 'deposit', currency: 'AUD', effective_date: '2026-01-02', amount },
      })
      expect(transfer.status()).toBe(201)
    }
    const firstSignIn = [
      'Verify your email to create a PortView account',
      'PortView account security notice',
    ]
    for (const { page: member, email, amount } of members) {
      await expect.poll(() => stack.emailSubjects(email)).toEqual(firstSignIn)
      await member.goto('/cash')
      await expect(member.getByRole('region', { name: 'Cash summary' })).toContainText('$' + amount)
      const rows = member.getByRole('table', { name: 'Cash transactions' }).getByRole('row')
      await expect(rows).toHaveCount(2)
      await expect(rows.nth(1)).toContainText('$' + amount)
      const balances = await member.request.get('/api/cash/balances')
      expect(await balances.json()).toMatchObject([{ currency: 'AUD', balance: amount }])
    }

    const { email } = members[0]
    await expect(await request.post('/api/auth/forgot-password', { data: { email } })).toBeOK()
    const link = await stack.emailLink(email, 'reset-password')
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token')
    const reset = await request.post('/api/auth/reset-password', {
      data: { token, new_password: randomUUID() },
    })
    expect(reset.status()).toBe(204)
    await expect
      .poll(() => stack.emailSubjects(email))
      .toEqual([
        ...firstSignIn,
        'Reset your PortView password',
        'Your PortView password has changed',
      ])
    expect(stack.emailSubjects(members[1].email)).toEqual(firstSignIn)
    expect((await page.request.get('/api/auth/me')).status()).toBe(401)
    expect((await (await other.request.get('/api/auth/me')).json()).email).toBe(members[1].email)
    await expect(await other.request.post('/api/auth/logout')).toBeOK()
    expect((await other.request.get('/api/auth/me')).status()).toBe(401)
  } finally {
    await other.close()
  }
})

test('the mobile demo works without API access and never exposes write controls', async ({
  page,
  tabKey,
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
  const jump = page.getByRole('button', { name: 'Jump to holdings' })
  await expect(jump).toBeInViewport({ ratio: 1 })
  await page.keyboard.press(tabKey)
  await expect(jump).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('group', { name: 'Holdings', exact: true })).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Holdings' })).toBeInViewport({ ratio: 1 })
  await page.keyboard.press(tabKey)
  await expect(page.getByRole('button', { name: 'All', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Positions', exact: true }).click()
  await page.getByRole('button', { name: '3 months' }).click()
  await expect(
    page.getByRole('img', { name: /Portfolio value in AUD over 3 months/ }),
  ).toBeVisible()
  await page.getByText('View chart data').press('Enter')
  await expect(page.getByRole('table', { name: /Portfolio value in AUD/ })).toContainText('107,420')
  await page.getByRole('button', { name: 'Losers' }).press('Enter')
  await expect(page.getByText('Harbour Bank')).toHaveCount(0)
  const holding = page.getByRole('listitem').filter({ hasText: 'Westgate Stores' })
  const summary = holding.locator('summary')
  await summary.evaluate((row) => row.scrollIntoView({ block: 'end' }))
  await summary.click()
  await expect(holding.getByText('Retail')).toBeVisible()
  await expect(holding.locator('dl')).toBeInViewport({ ratio: 1 })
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
