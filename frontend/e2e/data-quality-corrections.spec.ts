import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({
  portfolio: 'review',
  trace: 'off',
  screenshot: 'off',
  viewport: { width: 320, height: 900 },
  isMobile: true,
  hasTouch: true,
})

test('Operations can check the first shortfall and correct a sale on page two', async ({
  page,
  signIn,
}) => {
  await page.goto('/getting-started')
  await signIn()
  await page.getByRole('link', { name: 'Review data quality' }).tap()
  await expect(page.getByText('2 issues to review')).toBeVisible()
  await expect(page.getByText('First negative close', { exact: true })).toBeVisible()
  await expect(page.getByText('Oversold', { exact: true })).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Critical 2' }).tap()
  const blockers = page.getByRole('checkbox', { name: 'Blocks returns' })
  await blockers.tap()
  await page.getByRole('button', { name: 'Cash 1' }).tap()
  await expectNoHorizontalOverflow(page.locator('html'))
  await page.getByRole('link', { name: 'Review AUD history' }).tap()
  await expect(page).toHaveURL('/cash?currency=AUD')
  await expect(page.getByLabel('As of')).toHaveValue('2025-01-03')
  const add = page.getByRole('button', { name: 'Record transfer' })
  await expect(add).toHaveCount(0)
  await page.getByRole('button', { name: 'Show current cash' }).tap()
  await add.tap()
  const transfer = page.getByRole('dialog', { name: 'Record transfer' })
  await transfer.getByLabel('Transfer date').fill('2025-01-02')
  await transfer.getByLabel('Amount').fill('1200')
  await transfer.getByRole('button', { name: 'Save transfer' }).tap()
  await expect(page.getByText('Transfer recorded.')).toBeVisible()
  const back = page.getByRole('link', { name: 'Back to data quality' })
  await back.tap()
  await expect(page.getByText(/no longer flagged/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Critical 1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(blockers).toBeChecked()
  await expect(page.getByRole('button', { name: 'Cash 0' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('1 issue to review')).toBeVisible()
  await page.getByRole('button', { name: 'Show all issues' }).tap()
  await expect(blockers).not.toBeChecked()
  await page.getByRole('link', { name: /Review trade #/ }).tap()
  await expect(page.getByText('Review #27')).toBeVisible()
  const activity = page.getByRole('region', { name: 'Trade activity' })
  await expect(activity.getByText('26 trades')).toBeVisible()
  await expect(activity.getByText('25 buys')).toBeVisible()
  await expect(activity.getByText('1 sell')).toBeVisible()
  await activity.getByRole('button', { name: /Trade values/ }).tap()
  await expect(activity.getByText('$1,000.00')).toBeVisible()
  await expect(activity.getByText('$1,200.00')).toBeVisible()
  await page.getByRole('button', { name: 'Correct BHP trade 27' }).tap()
  const change = page.getByRole('dialog', { name: 'Correct trade #27' })
  await change.getByLabel('Quantity').fill('20')
  await change.getByLabel('Reason for change').fill('Matched units to contract note')
  await change.getByRole('button', { name: 'Save correction' }).tap()
  await expect(page.getByText(/Trade corrected/)).toBeVisible()
  await back.tap()
  await expect(page.getByText('No issues found in these checks')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('link', { name: 'Back to setup guide' }).tap()
  await expect(page.getByText('3 of 3 complete')).toBeVisible()
})
