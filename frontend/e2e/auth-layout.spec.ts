import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

test('sign-in and password recovery keep field focus and fit narrow screens', async ({ page }) => {
  await page.goto('/login')
  const email = page.getByLabel('Email', { exact: true })
  await expect(page).toHaveTitle('Sign in | PortView')
  await expect(email).toBeFocused()
  await expect(page.getByRole('banner')).toContainText('PortView')
  await checkAccessibility(page)
  await email.fill('example@example.org')
  await page.getByRole('link', { name: 'Forgot password?' }).press('Enter')
  await expect(page).toHaveTitle('Forgot password? | PortView')
  await expect(email).toBeFocused()
  await expect(email).toHaveValue('example@example.org')
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 400 : 800 })
    await expectNoHorizontalOverflow(page.locator('html'))
    await expect(page.getByRole('button', { name: 'Send reset link' })).toBeVisible()
  }
  await checkAccessibility(page)
  await page.setViewportSize({ width: 320, height: 600 })
  await page.goto('/reset-password')
  await expect(page).toHaveTitle('Reset your password | PortView')
  await expect(page.getByRole('alert')).toContainText('incomplete')
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('link', { name: 'Back to sign in' }).press('Enter')
  await expect(email).toBeFocused()
})
