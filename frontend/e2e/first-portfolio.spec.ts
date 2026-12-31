import type { Page } from '@playwright/test'

import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({
  portfolio: 'empty',
  viewport: { width: 320, height: 640 },
  isMobile: true,
  hasTouch: true,
  trace: 'off',
  screenshot: 'off',
})

async function recordTrade(page: Page, side: 'BUY' | 'SELL', date: string) {
  await page.getByRole('button', { name: 'Record trade' }).tap()
  const form = page.getByRole('dialog', { name: 'Record trade' })
  await form.getByLabel('Ticker').fill('BHP')
  await form.getByLabel('Trade date').fill(date)
  await form.getByLabel('Side').selectOption(side)
  await form.getByLabel('Quantity').fill('10')
  await form.getByLabel('Unit price').fill('40')
  await form.getByRole('button', { name: 'Save trade' }).tap()
  await expect(page.getByText(/BHP trade #\d+ recorded/)).toBeVisible()
}

test('Operations can set up an empty portfolio and finish the guide for this sign-in', async ({
  page,
  signIn,
}) => {
  await page.goto('/dashboard')
  await signIn()
  const welcome = page.getByRole('region', { name: 'Welcome to PortView' })
  const back = page.getByRole('link', { name: 'Back to setup guide' })
  const checks = page.getByRole('region', { name: 'Portfolio setup' })
  const guide = welcome.getByRole('link', { name: 'Open setup guide' })
  await expect(guide).toBeInViewport({ ratio: 1 })
  await expect(welcome).toContainText('sample deposit')
  await expect(page.getByText(/No trades yet/)).toBeVisible()
  await expect(page.locator('main a[href="/getting-started"]')).toHaveCount(1)
  await expectNoHorizontalOverflow(page.locator('html'))
  await expect(welcome.getByRole('button', { name: 'Dismiss for this session' })).toBeVisible()
  await guide.tap()
  await expect(checks).toContainText('0 of 3 complete')
  await expect(checks).toContainText('Use sample data only')
  await expect(checks).toContainText('$1,000 AUD')
  await expect(checks.getByText('Record transfer')).toBeVisible()
  const openCash = checks.getByRole('link', { name: 'Open Cash' })
  await expect(openCash).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)

  await openCash.tap()
  await page.getByRole('button', { name: 'Record transfer' }).tap()
  const transfer = page.getByRole('dialog', { name: 'Record transfer' })
  await expect(transfer.getByLabel('Transfer type')).toHaveValue('deposit')
  await transfer.getByLabel('Transfer date').fill('2025-01-02')
  await transfer.getByLabel('Amount').fill('1000')
  await transfer.getByLabel('Reference').fill('Opening deposit')
  await transfer.getByRole('button', { name: 'Save transfer' }).tap()
  await expect(page.getByText('Opening deposit')).toBeVisible()
  await expect(page).toHaveURL('/cash?currency=AUD')
  await back.tap()
  await expect(checks).toContainText('1 of 3 complete')
  await expect(checks).not.toContainText('$1,000 AUD')
  await expect(checks.getByText('Preview trades')).toBeVisible()
  await expect(checks.getByRole('link', { name: 'security catalogue' })).toHaveAttribute(
    'href',
    '/securities',
  )

  await checks.getByRole('link', { name: 'Open Trades' }).tap()
  await recordTrade(page, 'BUY', '2025-01-03')
  await back.tap()
  await expect(checks).toContainText('3 of 3 complete')
  await expect(checks).toContainText('Prices are current')
  await checks.getByRole('button', { name: /Market prices/ }).tap()
  await checks.getByRole('link', { name: 'Open Holdings' }).tap()
  await expect(page.getByRole('region', { name: 'Market data' })).toBeVisible()
  await back.tap()

  await checks.getByRole('button', { name: /Trade history/ }).tap()
  await checks.getByRole('link', { name: 'Open Trades' }).tap()
  await recordTrade(page, 'SELL', '2025-01-06')
  await back.tap()
  await expect(checks).toContainText('All positions are closed')
  await checks.getByRole('button', { name: /Market prices/ }).tap()
  await checks.getByRole('link', { name: 'Open Holdings' }).tap()
  await expect(page).toHaveURL('/holdings?closed=1')
  const showClosed = page.getByRole('checkbox', { name: /Show closed positions/ })
  await expect(showClosed).toBeChecked()
  await showClosed.tap()
  await expect(page).toHaveURL('/holdings')
  await expect(showClosed).not.toBeChecked()
  await back.tap()

  await checks.getByRole('button', { name: 'Finish guide' }).tap()
  await expect(page).toHaveURL('/dashboard')
  await expect(page.getByRole('link', { name: 'View closed positions' })).toBeVisible()
  await expect(welcome).toHaveCount(0)
  await page.getByRole('button', { name: 'Menu' }).tap()
  await page.getByRole('button', { name: 'Sign out' }).tap()
  await signIn()
  await expect(welcome).toBeVisible()
})
