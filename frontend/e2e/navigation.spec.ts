import type { Page } from '@playwright/test'
import { expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, holdNextRequest, test } from './fixtures.ts'

test('header controls follow the same visual and keyboard order on desktop and mobile', async ({
  page,
  tabKey,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn()
  await expect(page.getByText('Initial funding')).toBeVisible()
  const header = page.getByRole('banner')
  const nav = header.getByRole('navigation', { name: 'Main' })
  const search = header.getByRole('button', { name: /^Search PortView/ })
  const bell = header.getByRole('button', { name: /^Notifications/ })
  const account = header.getByRole('link', { name: /^Account for/ })
  const signOut = header.getByRole('button', { name: 'Sign out' })
  const menu = header.getByRole('button', { name: 'Menu' })
  await expect(search).toBeVisible()

  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 800 })
    const controls =
      width === 1280
        ? [nav.getByRole('link').last(), search, bell, account, signOut]
        : [search, bell, menu]
    await controls[0].focus()
    let right = 0
    for (const [index, control] of controls.entries()) {
      if (index > 0) await page.keyboard.press(tabKey)
      await expect(control).toBeFocused()
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = await control.boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(right)
      right = box!.x + box!.width
    }
  }

  await expect(signOut).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(account).toBeVisible()
  await account.focus()
  await page.keyboard.press(tabKey)
  await expect(signOut).toBeFocused()
})

test('the full navigation fits a long account name and identifies the active page in high contrast', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 1280, height: 850 })
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await page.goto('/cash')
  await signIn()
  await page.route('**/api/auth/me', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      json: {
        ...(await response.json()),
        ai_enabled: true,
        name: 'Example Portfolio Operations Account',
      },
    })
  })
  await page.reload()
  const header = page.getByRole('banner')
  const home = header.getByRole('link', { name: 'PortView home' })
  const nav = header.getByRole('navigation', { name: 'Main' })
  await expect(header.getByRole('link', { name: /Account for Example Portfolio/ })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Research' })).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  const active = nav.getByRole('link', { name: 'Cash' })
  await expect(active).toHaveCSS('text-decoration-line', 'underline')
  await expect(page.getByRole('main')).toHaveCSS('animation-name', 'none')
  const brandBox = await home.boundingBox()
  const navBox = await nav.boundingBox()
  expect(brandBox!.x + brandBox!.width).toBeLessThanOrEqual(navBox!.x)
  await home.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()
})

test('keyboard users can skip navigation and return from cash dialogs', async ({
  page,
  tabKey,
  signIn,
}) => {
  await page.goto('/cash')
  await expect(page.getByRole('heading', { name: 'Sign in', level: 1 })).toBeVisible()
  await signIn()
  await expect(page.getByText('Initial funding')).toBeVisible()
  await page.reload()
  const record = page.getByRole('button', { name: 'Record transfer' })
  await expect(record).toBeEnabled()
  await page.keyboard.press(tabKey)
  const skip = page.getByRole('link', { name: 'Skip to main content' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  await page.keyboard.press(tabKey)
  const download = page.getByRole('button', { name: 'Export CSV' })
  await expect(download).toBeFocused()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Export cash transfers' })
  await expect(dialog.getByLabel('From (optional)')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(download).toBeFocused()
  await page.keyboard.press(tabKey)
  const upload = page.getByRole('button', { name: 'Import CSV' })
  await expect(upload).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('link', { name: 'Download CSV template' })).toBeFocused()
  await page.keyboard.press(tabKey)
  await expect(page.getByLabel('Cash CSV file')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(upload).toBeFocused()
  await page.keyboard.press(tabKey)
  await expect(record).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Transfer type')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(record).toBeFocused()
  for (const name of ['Activity', 'Balance history', 'Import history']) {
    await page.keyboard.press(tabKey)
    await expect(page.getByRole('button', { name, exact: true })).toBeFocused()
  }
})

test('watchlist and catalogue headings retain focus when their data arrives', async ({
  page,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn()
  await expect(page.getByText('Initial funding')).toBeVisible()
  await page.getByRole('link', { name: 'Watchlist', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Add security' })).toBeEnabled()
  await expect(page.getByRole('heading', { level: 1, name: 'Watchlist' })).toBeFocused()
  await page.getByRole('link', { name: 'Security catalogue' }).click()
  await expect(page.getByRole('table', { name: 'Securities in the catalogue' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Security catalogue' })).toBeFocused()
})

test('allocation keeps keyboard focus through loading without stealing it from navigation', async ({
  page,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn()
  const nav = page.getByRole('navigation', { name: 'Main' })
  const cash = nav.getByRole('link', { name: 'Cash', exact: true })
  const allocation = nav.getByRole('link', { name: 'Allocation' })
  const heading = page.getByRole('heading', { name: 'Allocation', level: 1 })

  for (const moveFocus of [false, true]) {
    const release = await holdNextRequest(page, '**/api/allocation?*')
    await expect(page).toHaveTitle('Cash | PortView')
    await allocation.press('Enter')
    try {
      await expect(page.getByText('Loading allocation…')).toBeVisible()
      await expect(heading).toBeFocused()
      await expect(page).toHaveTitle('Allocation | PortView')
      if (moveFocus) await cash.focus()
    } finally {
      release()
    }
    await expect(page.getByRole('combobox', { name: 'Currency', exact: true })).toBeVisible()
    await expect(moveFocus ? cash : heading).toBeFocused()
    await cash.press('Enter')
  }
})

test('the dashboard values the holding and shows its sector on hover', async ({ page, signIn }) => {
  await page.goto('/dashboard')
  await signIn()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await page.getByRole('heading', { name: 'Sector allocation' }).scrollIntoViewIfNeeded()
  const sector = page.getByRole('img', { name: 'Share of market value in each sector' })
  await expect(sector.locator('canvas')).toBeVisible()
  await expect(async () => {
    await sector.hover()
    await expect(sector).toContainText('Materials', { timeout: 500 })
  }).toPass({ timeout: 5000 })
  await expect(sector).toContainText('100.0% · $450.00')
})

function trackChartRequests(page: Page) {
  const files = new Set<string>()
  page.on('request', (request) => {
    const name = request.url().match(/\/assets\/(ChartCanvas|zrender)-.*\.js$/)?.[1]
    if (name) files.add(name)
  })
  return files
}

test('a phone can open the dashboard before downloading the chart renderer', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 390, height: 600 })
  const chartFiles = trackChartRequests(page)
  await page.goto('/dashboard')
  await signIn()
  const label = 'Share of market value in each sector'
  const data = page.getByText('View chart data for ' + label)
  await expect(data).toBeVisible()
  await expect(data).not.toBeInViewport()
  await expect(page.getByText('Valuations by date')).toBeVisible()
  expect(chartFiles.size).toBe(0)

  await data.press('Enter')
  await expect(page.getByRole('table', { name: label })).toBeVisible()
  await expect(page.getByRole('img', { name: label }).locator('canvas')).toBeVisible()
  expect(chartFiles).toEqual(new Set(['ChartCanvas', 'zrender']))
  await expect(data).toBeFocused()
})

test('Income loads the chart only when switching from payments to analytics', async ({
  page,
  signIn,
}) => {
  const chartFiles = trackChartRequests(page)
  await page.goto('/income')
  await signIn()
  await expect(page.getByRole('row', { name: /BHP.*15\.00/ })).toBeVisible()
  expect(chartFiles.size).toBe(0)

  await page.getByLabel('Calendar year').selectOption('2025')
  await page.getByRole('button', { name: 'Analytics' }).click()
  const chart = page.getByRole('img', { name: 'Monthly net income in AUD for 2025 and 2024' })
  await expect(chart.locator('canvas')).toBeVisible()
  expect(chartFiles).toEqual(new Set(['ChartCanvas', 'zrender']))
})

test('monthly figures stay available when the chart download fails', async ({ page, signIn }) => {
  await page.route('**/assets/ChartCanvas-*.js', (route) => route.abort())
  await page.goto('/income')
  await signIn()
  await page.getByLabel('Calendar year').selectOption('2025')
  await page.getByRole('button', { name: 'Analytics' }).click()
  await expect(page.getByText(/Couldn’t load the chart for Monthly net income/)).toBeVisible()
  await page.getByText('Monthly figures').click()
  await expect(page.getByRole('row', { name: /^Feb / })).toContainText('$15.00')
  await page.getByRole('button', { name: 'Payments', exact: true }).click()
  await expect(page.getByRole('row', { name: /BHP.*15\.00/ })).toBeVisible()
})

test('a failed Watchlist download leaves navigation available and Retry reloads the page', async ({
  page,
  signIn,
}) => {
  await page.goto('/cash')
  await signIn()
  await expect(page.getByText('Initial funding')).toBeVisible()
  await page.route('**/assets/WatchlistPage-*.js', (route) => route.abort(), { times: 1 })
  const nav = page.getByRole('navigation', { name: 'Main' })
  await nav.getByRole('link', { name: 'Watchlist' }).click()
  await expect(page.getByRole('alert')).toContainText('This page couldn’t load')
  await expect(nav.getByRole('link', { name: 'Cash' })).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page).toHaveURL('/watchlist')
  await expect(page.getByRole('button', { name: 'Add security' })).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test.describe('mobile navigation', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('the menu closes after changing pages and returns focus on Escape', async ({
    page,
    signIn,
  }) => {
    await page.goto('/income')
    await signIn('analyst')
    const menu = page.getByRole('button', { name: 'Menu' })
    await expect(page.getByRole('heading', { name: 'Payment history' })).toBeVisible()
    await menu.tap()
    await page.getByRole('link', { name: 'Cash', exact: true }).tap()
    await expect(page.getByText('Initial funding')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Cash', level: 1 })).toBeFocused()
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await menu.tap()
    await page.getByRole('link', { name: 'Trades', exact: true }).focus()
    await page.keyboard.press('Escape')
    await expect(menu).toBeFocused()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden()
  })
})
