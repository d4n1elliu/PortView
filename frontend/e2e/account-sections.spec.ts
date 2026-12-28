import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

test('account links retain focus through sign-in, resize and in-page navigation', async ({
  page,
  tabKey,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/account#report-emails')
  await signIn()
  await expect(page.getByRole('switch', { name: 'Weekly report' })).toBeVisible()
  await expect(page.locator('#report-emails')).toBeFocused()
  await expect(page.locator('#report-emails')).toBeInViewport()
  const navigation = page.getByRole('navigation', { name: 'Account sections' })
  await navigation.getByRole('link', { name: 'Password' }).press('Enter')
  await expect(page.locator('#change-password')).toBeFocused()
  await page.keyboard.press(tabKey)
  await expect(page.getByLabel('Current password', { exact: true })).toBeFocused()
  await page.getByText('Your permissions', { exact: true }).click()
  await expect(page.getByText(/Manage the security catalogue/)).toBeVisible()
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 760 })
    await expectNoHorizontalOverflow(page.locator('html'))
    if (width === 320 || width === 1440) await checkAccessibility(page)
  }
  await navigation.getByRole('link', { name: 'Email alerts' }).click()
  await expect(page.locator('#price-alert-emails')).toBeFocused()
  await page.getByRole('link', { name: 'Notification preferences' }).click()
  await expect(page.getByRole('heading', { name: 'Notification preferences' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Account', exact: true })).toHaveAttribute(
    'href',
    '/account',
  )
})
