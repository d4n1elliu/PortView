import { randomBytes } from 'node:crypto'

import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test('public policies work on a narrow screen when the API is unavailable', async ({
  page,
  tabKey,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.route('**/api/**', (route) => route.abort())
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Couldn’t check your session' })).toBeVisible()
  const footer = page.getByRole('contentinfo')
  await expect(footer).toContainText('For demonstration purposes only.')
  for (const [label, path, title] of [
    ['Privacy Policy', '/privacy', 'Privacy Policy'],
    ['Terms of Use', '/terms', 'Terms of Use'],
    ['Disclaimer', '/disclaimer', 'Financial Disclaimer'],
  ]) {
    const link = footer.getByRole('link', { name: label })
    await link.press('Enter')
    await expect(page).toHaveURL(path)
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeFocused()
    await expect(link).toHaveAttribute('aria-current', 'page')
    if (path === '/privacy') {
      const menu = page.getByRole('navigation', { name: 'On this page' })
      await menu.locator('summary').click()
      await menu.getByRole('link', { name: 'Privacy requests and complaints' }).click()
      const contact = page.getByRole('heading', { name: 'Privacy requests and complaints' })
      await expect(contact).toBeFocused()
      await expect(contact).toBeInViewport()
      await page.keyboard.press(tabKey)
      const email = page.getByRole('link', { name: 'privacy@portview.dev' })
      await expect(email).toBeFocused()
      await expect(email).toHaveAttribute('href', 'mailto:privacy@portview.dev')
    }
    await expectNoHorizontalOverflow(page.locator('html'))
    await checkAccessibility(page)
    const largeText = await page.addStyleTag({ content: 'html { font-size: 200% }' })
    await expectNoHorizontalOverflow(page.locator('html'))
    await largeText.evaluate((node) => node.remove())
  }
})

test('keyboard users can read a section and return to their signed-in portfolio', async ({
  page,
  signIn,
}) => {
  await page.goto('/login')
  await page.getByRole('link', { name: 'Terms of Use' }).click()
  await page.getByRole('link', { name: 'Back to PortView' }).click()
  await expect(page).toHaveURL('/')
  await page.getByRole('link', { name: 'Sign in' }).press('Enter')
  await expect(page).toHaveURL('/login')
  await signIn()
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  await page.getByRole('link', { name: 'Privacy Policy' }).press('Enter')
  await page.getByRole('link', { name: 'Cookies' }).press('Enter')
  await expect(page).toHaveURL('/privacy#cookies')
  const cookies = page.getByRole('heading', { name: 'Cookies' })
  await expect(cookies).toBeFocused()
  await page.reload()
  await expect(cookies).toBeFocused()
  await expect(cookies).toBeInViewport()
  await checkAccessibility(page)
  await page.getByRole('link', { name: 'Back to top' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeFocused()
  await page.getByRole('link', { name: 'Back to PortView' }).press('Enter')
  await expect(page).toHaveURL('/dashboard')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
})

test('reading a policy preserves the password reset form and keeps the token private', async ({
  page,
}) => {
  await page.goto('/reset-password#token=' + randomBytes(32).toString('base64url'))
  await expect(page).toHaveURL('/reset-password')
  const reset = page.getByLabel('New password', { exact: true })
  await expect(reset).toBeVisible()
  const newPage = page.context().waitForEvent('page')
  await page.getByRole('link', { name: /Privacy Policy.*opens in a new tab/ }).click()
  const policy = await newPage
  await expect(policy).toHaveURL('/privacy')
  await expect(policy.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible()
  expect(await policy.locator('html').evaluate((node) => node.ownerDocument.referrer)).toBe('')
  await policy.close()
  await expect(reset).toBeVisible()
})
