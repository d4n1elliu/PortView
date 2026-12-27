import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

test('global search opens a security and prefilled forms without changing the ledger', async ({
  page,
  signIn,
}) => {
  const search = page.getByRole('button', { name: 'Search PortView' })
  const panel = page.getByRole('dialog', { name: 'Search PortView' })
  const field = panel.getByRole('combobox')
  const catalogue: string[] = []
  const writes: string[] = []
  await page.goto('/holdings')
  await expect(search).toHaveCount(0)
  await signIn()
  await expect(page.getByRole('heading', { name: 'Holdings' })).toBeVisible()
  await expect(search).toBeVisible()
  await checkAccessibility(page)
  page.on('request', (request) => {
    const { pathname, search } = new URL(request.url())
    if (pathname === '/api/securities') catalogue.push(pathname + search)
    if (pathname.startsWith('/api/') && request.method() !== 'GET') writes.push(pathname)
  })
  let resume!: () => void
  const hold = new Promise<void>((resolve) => {
    resume = resolve
  })
  await page.route(
    '**/api/securities',
    async (route) => {
      await hold
      await route.continue()
    },
    { times: 1 },
  )
  try {
    await search.focus()
    await page.keyboard.press('Control+k')
    await page.keyboard.type('materials')
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('materials')
    await expect(panel.getByText('Loading securities…')).toBeVisible()
  } finally {
    resume()
  }
  await expect(panel.getByRole('option', { name: /BHP Group/ })).toBeVisible()
  await expect(panel.getByRole('option', { name: /Rio Tinto/ })).toBeVisible()
  await field.fill('bhp.ax')
  await expect(panel.getByRole('option', { selected: true })).toContainText('BHP Group')
  await checkAccessibility(page)
  expect(catalogue).toEqual(['/api/securities'])
  await field.press('Enter')
  await expect(page).toHaveURL('/securities/BHP')
  await expect(page.getByRole('heading', { name: 'BHP', exact: true })).toBeVisible()

  await search.click()
  await field.fill('BHP')
  await expect(panel.getByRole('option', { name: /Manage BHP/ })).toBeVisible()
  await field.press('ArrowDown')
  await expect(panel.getByRole('option', { selected: true })).toContainText('Manage BHP')
  await field.press('Enter')
  await expect(page).toHaveURL('/watchlist?ticker=BHP')
  const watch = page.getByRole('dialog', { name: 'Add to watchlist' })
  await expect(watch.getByLabel('Security')).toHaveValue('BHP')
  await page.keyboard.press('Control+k')
  await expect(panel).toHaveCount(0)
  await watch.getByRole('button', { name: 'Cancel' }).click()

  await search.click()
  await field.fill('CBA')
  await panel.getByRole('option', { name: /Record CBA trade/ }).click()
  await expect(page).toHaveURL('/trades?record=CBA')
  const trade = page.getByRole('dialog', { name: 'Record trade' })
  await expect(trade.getByLabel('Ticker')).toHaveValue('CBA')
  await trade.getByRole('button', { name: 'Cancel' }).click()
  await expect(trade).toHaveCount(0)
  expect(writes).toEqual([])
})

test('page search stays usable on catalogue errors and Escape restores focus', async ({
  page,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn('analyst')
  await expect(page.getByText('Initial funding')).toBeVisible()
  const button = page.getByRole('button', { name: 'Search PortView' })
  const panel = page.getByRole('dialog', { name: 'Search PortView' })
  const field = panel.getByRole('combobox')
  await page.route('**/api/securities', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await button.press('Enter')
  await expect(panel.getByRole('alert')).toContainText('You can still search pages')
  await field.fill('portfolio statement')
  await expect(panel.getByRole('option', { selected: true })).toContainText('Portfolio statement')
  await field.fill('BHP')
  await panel.getByRole('button', { name: 'Try again' }).click()
  await expect(panel.getByRole('option', { name: /BHP Group/ })).toBeVisible()
  await expect(panel.getByRole('option', { name: /Record BHP trade/ })).toHaveCount(0)
  await expect(field).toBeFocused()
  await field.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(button).toBeFocused()
  await button.press('Enter')
  await panel.getByRole('button', { name: 'Close search' }).click()
  await expect(button).toBeFocused()
  await page.keyboard.press('Meta+k')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('')
  await field.fill('notification preferences')
  await field.press('Enter')
  await expect(page).toHaveURL('/notifications/preferences')
  await expect(page.getByRole('heading', { name: 'Notification preferences' })).toBeFocused()
})

test('the catalogue remains reachable when the search download fails', async ({ page, signIn }) => {
  await page.route('**/assets/GlobalSearch-*.js', (route) => route.abort())
  await page.goto('/cash')
  await signIn()
  await expect(page.getByText('Initial funding')).toBeVisible()
  await page.getByRole('link', { name: 'Search the security catalogue' }).click()
  await expect(page).toHaveURL('/securities')
  await expect(page.getByRole('heading', { name: 'Security catalogue' })).toBeVisible()
})

test.describe('mobile search', () => {
  test.use({ viewport: { width: 320, height: 600 }, isMobile: true, hasTouch: true })
  test('touch users can clear a query and reach reports on a narrow screen', async ({
    page,
    signIn,
  }) => {
    await page.goto('/holdings')
    await signIn()
    const panel = page.getByRole('dialog', { name: 'Search PortView' })
    await page.getByRole('button', { name: 'Search PortView' }).tap()
    const field = panel.getByRole('combobox')
    await expect(field).toBeFocused()
    await expectNoHorizontalOverflow(panel)
    await checkAccessibility(page)
    await field.fill('unlikely security')
    await expect(panel.getByText('No matches found')).toBeVisible()
    await panel.getByRole('button', { name: 'Clear search' }).tap()
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('')
    await field.fill('Commonwealth')
    await expect(panel.getByRole('option', { name: /Commonwealth Bank/ })).toBeVisible()
    await expectNoHorizontalOverflow(panel)
    await field.fill('reports')
    await panel.getByRole('option', { name: /Portfolio reports/ }).tap()
    await expect(page).toHaveURL('/reports')
    await expectNoHorizontalOverflow(page.locator('html'))
  })
})
