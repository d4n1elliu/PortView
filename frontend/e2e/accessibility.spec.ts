import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ viewport: { width: 320, height: 740 }, reducedMotion: 'reduce' })

test('wide positions scroll and sort by keyboard without moving the page sideways', async ({
  page,
  tabKey,
  signIn,
}) => {
  await page.goto('/holdings')
  await signIn()
  const name = 'Portfolio positions'
  await expect(page.getByRole('list', { name })).toBeVisible()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  const region = page.getByRole('region', { name })
  const table = page.getByRole('table', { name })
  const sort = table.getByRole('button', { name: 'Security' })
  await expect(region).toHaveAccessibleDescription(/Scroll horizontally/)
  await expectNoHorizontalOverflow(page.locator('html'))
  await sort.focus()
  await page.keyboard.press('Shift+' + tabKey)
  await expect(region).toBeFocused()
  await page.keyboard.press('ArrowRight', { delay: 80 })
  await expect.poll(() => region.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
  await page.keyboard.press(tabKey)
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
  await expect(page.getByRole('list', { name })).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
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
  tabKey,
  signIn,
}) => {
  await page.goto('/dashboard')
  await signIn()
  const summary = page.getByText('Valuations by date')
  expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await summary.focus()
  await page.keyboard.press('Enter')
  const region = page.getByRole('region', { name: 'Portfolio values and daily transfers in AUD' })
  await expect(region).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await page.keyboard.press(tabKey)
  await expect(region).toBeFocused()
  await page.keyboard.press('ArrowRight', { delay: 80 })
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
  await page.getByText('View chart data for ' + name).focus()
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

test('the header adapts to larger text without covering the brand or leaving the menu open', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/dashboard')
  await signIn()
  const root = page.locator('html')
  const menu = page.getByRole('button', { name: 'Menu', exact: true })
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(nav).toBeVisible()
  const larger = await page.addStyleTag({ content: 'html { font-size: 150% }' })
  await expect(menu).toBeVisible()
  await expectNoHorizontalOverflow(root)
  await menu.click()
  await expect(nav).toBeVisible()
  await larger.evaluate((node) => node.remove())
  await expect(menu).toBeHidden()
  await expect(page.locator('header button').filter({ hasText: 'Menu' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await page.setViewportSize({ width: 320, height: 740 })
  await page.addStyleTag({ content: 'html { font-size: 150% }' })
  await expect(nav).toBeHidden()
  const brand = await page.getByRole('link', { name: 'PortView home' }).boundingBox()
  const search = await page.getByRole('button', { name: /Search PortView/ }).boundingBox()
  expect(brand!.x + brand!.width <= search!.x || brand!.y + brand!.height <= search!.y).toBe(true)
  await expectNoHorizontalOverflow(root)
  await menu.press('Enter')
  await expect(nav).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
})

test('the open menu and trade filters fit mobile, tablet and desktop layouts', async ({
  page,
  signIn,
}) => {
  await page.goto('/trades')
  await signIn()
  await page.getByRole('button', { name: 'Filters and sort' }).click()
  const menu = page.getByRole('button', { name: 'Menu' })
  const nav = page.getByRole('navigation', { name: 'Main' })
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 740 })
    const layout = width < 1280 ? 'list' : 'table'
    await expect(page.getByRole(layout, { name: 'Trade records' })).toBeVisible()
    await expect(page.getByLabel('From', { exact: true })).toBeVisible()
    await expect(page.getByLabel('To', { exact: true })).toBeVisible()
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
