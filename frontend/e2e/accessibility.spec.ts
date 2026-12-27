import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

test.use({ viewport: { width: 320, height: 740 }, reducedMotion: 'reduce' })

async function expectNoHorizontalOverflow(container: Locator) {
  await expect.poll(() => container.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0)
}

async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const issues = violations.flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => ({ id, target, failureSummary })),
  )
  expect(issues).toEqual([])
}

test('wide positions scroll and sort by keyboard without moving the page sideways', async ({
  page,
  signIn,
}) => {
  await page.goto('/holdings')
  await signIn()
  const name = 'Portfolio positions'
  const region = page.getByRole('region', { name })
  const table = page.getByRole('table', { name })
  const sort = table.getByRole('button', { name: 'Security' })
  await expect(region).toHaveAccessibleDescription(/Scroll horizontally/)
  await expectNoHorizontalOverflow(page.locator('html'))
  await sort.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(region).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => region.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
  await page.keyboard.press('Tab')
  await expect(sort).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(table.getByRole('columnheader', { name: 'Security' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
})

test('the catalogue drops its extra tab stop when all columns fit', async ({ page, signIn }) => {
  await page.goto('/securities')
  await signIn()
  const name = 'Securities in the catalogue'
  const table = page.getByRole('table', { name })
  const region = page.getByRole('region', { name })
  await expect(region).toHaveAttribute('tabindex', '0')
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(region).toHaveCount(0)
  await expect(table).toBeVisible()
  await expect(table.locator('..')).not.toHaveAttribute('tabindex')
  await checkAccessibility(page)
})

test('expanding valuations makes a wide table reachable without a mouse', async ({
  page,
  signIn,
}) => {
  await page.goto('/dashboard')
  await signIn()
  const summary = page.getByText('Valuations by date')
  await summary.focus()
  await page.keyboard.press('Enter')
  const region = page.getByRole('region', { name: 'Portfolio values and daily transfers in AUD' })
  await expect(region).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await page.keyboard.press('Tab')
  await expect(region).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => region.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
  await checkAccessibility(page)
})

test('sector figures are available without a pointer or a chart download', async ({
  page,
  signIn,
}) => {
  await page.route('**/assets/ChartCanvas-*.js', (route) => route.abort())
  await page.goto('/dashboard')
  await signIn()
  const name = 'Share of market value in each sector'
  await expect(
    page.getByText('Couldn’t load the chart for ' + name, { exact: false }),
  ).toBeVisible()
  await page.getByText('View chart data for ' + name).press('Enter')
  const table = page.getByRole('table', { name })
  await expect(table.getByRole('row', { name: /Materials/ })).toContainText('100.0% · $450.00')
  await expectNoHorizontalOverflow(page.locator('html'))
})

test.describe('touch controls on a short screen', () => {
  test.use({ viewport: { width: 320, height: 400 }, isMobile: true, hasTouch: true })

  test('sign-in and the cash form fit without hiding the final field or actions', async ({
    page,
    signIn,
  }) => {
    await page.goto('/cash')
    const show = page.getByRole('button', { name: 'Show password' })
    await expect(show).toHaveCSS('height', '44px')
    await expect(page.getByLabel('Email')).toHaveCSS('font-size', '16px')
    await expectNoHorizontalOverflow(page.locator('html'))
    await checkAccessibility(page)
    await signIn()
    const record = page.getByRole('button', { name: 'Record transfer' })
    await record.tap()
    const dialog = page.getByRole('dialog', { name: 'Record transfer' })
    await expectNoHorizontalOverflow(dialog)
    const reference = dialog.getByLabel('Reference')
    await reference.tap()
    await expect(reference).toBeFocused()
    await expect(reference).toBeInViewport({ ratio: 1 })
    await checkAccessibility(page)
    await dialog.getByRole('button', { name: 'Cancel' }).tap()
    await expect(dialog).toHaveCount(0)
    await expect(record).toBeFocused()
    await expectNoHorizontalOverflow(page.locator('html'))
  })
})

test('the open menu and trade filters fit mobile, tablet and desktop layouts', async ({
  page,
  signIn,
}) => {
  await page.goto('/trades')
  await signIn()
  await expect(page.getByRole('table', { name: 'Trade records' })).toBeVisible()
  const menu = page.getByRole('button', { name: 'Menu' })
  const nav = page.getByRole('navigation', { name: 'Main' })
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 740 })
    if (width < 1280) await menu.click()
    await expect(nav.getByRole('link', { name: 'Trades' })).toBeVisible()
    await expectNoHorizontalOverflow(page.locator('html'))
    await checkAccessibility(page)
    if (width < 1280) {
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
    }
  }
})
