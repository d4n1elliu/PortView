import type { Page } from '@playwright/test'

import {
  checkAccessibility,
  expectIntactAmount,
  expectNoHorizontalOverflow,
} from './accessibility.ts'
import { expect, holdNextRequest, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

const endpoint = '/api/dashboard/layout'

async function signIn(page: Page, email: string, password: string) {
  await expect(await page.request.post('/api/auth/login', { data: { email, password } })).toBeOK()
}

async function addView(page: Page, name: string, section: 'holdings' | 'trades') {
  const settings =
    section === 'holdings' ? { page: section, sector: 'Materials' } : { page: section, side: 'BUY' }
  const response = await page.request.post('/api/saved-views', { data: { name, settings } })
  await expect(response).toBeOK()
  return (await response.json()).id as string
}

function controls(page: Page) {
  const dialog = page.getByRole('dialog')
  return {
    edit: page.getByRole('button', { name: 'Customise dashboard' }),
    dialog,
    save: dialog.getByRole('button', { name: 'Save changes' }),
    views: page.getByRole('navigation', { name: 'Pinned views' }),
    select: dialog.getByLabel('Pin a saved view'),
  }
}

test('saves chart and shortcut order across sessions and rejects a stale edit', async ({
  page,
  browser,
  stack,
}) => {
  const account = 'dashboard@example.org'
  await signIn(page, account, stack.password)
  const materials = await addView(page, 'Materials review', 'holdings')
  const buys = await addView(page, 'Purchases', 'trades')
  await page.goto('/dashboard')
  const { edit, dialog, save, views, select } = controls(page)
  await expect(page.getByRole('heading', { name: 'Performance' })).toBeVisible()
  await edit.click()
  await expect(save).toBeDisabled()
  const performance = dialog.getByRole('checkbox', { name: 'Performance' })
  await performance.focus()
  await page.keyboard.press('Space')
  await expect(performance).not.toBeChecked()
  await expect(performance).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Performance' })).toBeVisible()
  await edit.click()
  await expect(performance).toBeChecked()
  await performance.uncheck()
  await dialog.getByRole('checkbox', { name: 'Holdings value and cost basis' }).uncheck()
  const up = dialog.getByRole('button', { name: 'Move Sector allocation up' })
  await up.focus()
  await page.keyboard.press('Enter')
  await expect(up).toBeFocused()
  await expect(up).toBeDisabled()
  const down = dialog.getByRole('button', { name: 'Move Sector allocation down' })
  await down.focus()
  await page.keyboard.press('Enter')
  await expect(down).toBeFocused()
  await expect(up).toBeEnabled()
  await up.click()
  await select.selectOption(materials)
  await expect(select).toBeFocused()
  await select.selectOption(buys)
  const unpin = dialog.getByRole('button', { name: 'Unpin Purchases' })
  await expect(unpin).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(select).toBeFocused()
  await select.selectOption(buys)
  await dialog.getByRole('button', { name: 'Move pinned view Purchases up' }).click()
  await checkAccessibility(page)
  await save.click()
  await expect(edit).toBeFocused()
  const titles = page.getByRole('heading', {
    name: /^(Portfolio value over time|Sector allocation|Unrealised P&L by holding)$/,
  })
  await expect(titles).toHaveText([
    'Sector allocation',
    'Portfolio value over time',
    'Unrealised P&L by holding',
  ])
  await expect(views.getByRole('link').first()).toHaveAttribute('href', '/trades?view=' + buys)
  await expect(views.getByRole('link').last()).toHaveAttribute(
    'href',
    '/holdings?view=' + materials,
  )
  await expect(page.getByRole('heading', { name: 'Performance' })).toHaveCount(0)

  const second = await browser.newPage({ baseURL: stack.url })
  try {
    await signIn(second, account, stack.password)
    const hidden: string[] = []
    second.on('request', (request) => {
      if (/\/api\/portfolio\/(performance|history|risk)\b/.test(request.url()))
        hidden.push(request.url())
    })
    await second.goto('/dashboard')
    const other = controls(second)
    await expect(other.views.getByRole('link').first()).toContainText('Purchases')
    await expect(second.getByRole('heading', { name: 'Sector allocation' })).toBeVisible()
    expect(hidden).toEqual([])
    await other.views.getByRole('link', { name: /Materials review/ }).click()
    await expect(second.getByLabel('Sector', { exact: true })).toHaveValue('Materials')
    await second.goto('/dashboard')
    await edit.click()
    await dialog.getByRole('checkbox', { name: 'Sector allocation' }).uncheck()
    await other.edit.click()
    await other.dialog.getByRole('button', { name: 'Restore defaults' }).click()
    await other.save.click()
    await expect(other.dialog).toHaveCount(0)
    await save.click()
    await expect(dialog.getByText(/dashboard has changed elsewhere/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Reload latest' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(views).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Performance' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Sector allocation' })).toBeVisible()
    const layout = await (await page.request.get(endpoint)).json()
    expect(layout.revision).toBe(2)
    expect(layout.pinned_ids).toEqual([])
    expect(layout.views).toHaveLength(2)
  } finally {
    await second.close()
  }
})

test.describe('mobile dashboard', () => {
  test.use({ viewport: { width: 320, height: 540 }, isMobile: true, hasTouch: true })

  test('limits pins, preserves a failed draft and keeps the save action in reach', async ({
    page,
    stack,
  }) => {
    await signIn(page, 'pins@example.org', stack.password)
    const long = 'N'.repeat(60)
    const ids = []
    for (const name of ['March', 'April', 'May', long, 'July']) {
      ids.push(await addView(page, name, 'trades'))
    }
    await page.goto('/dashboard')
    const { edit, dialog, save, views, select } = controls(page)
    await edit.tap()
    await expect(save).toBeInViewport()
    for (const id of ids.slice(0, 4)) await select.selectOption(id)
    await expect(dialog.getByText('4 of 4 pinned')).toBeVisible()
    await expect(select).toHaveCount(0)
    await expectNoHorizontalOverflow(dialog)
    await expect(save).toBeInViewport()
    await dialog.getByRole('button', { name: 'Unpin March' }).tap()
    await select.selectOption(ids[4])
    await checkAccessibility(page)
    await page.route('**' + endpoint, (route) => route.fulfill({ status: 503 }), { times: 1 })
    await save.tap()
    await expect(dialog.getByRole('alert')).toBeInViewport()
    await expect(dialog.getByText('4 of 4 pinned')).toBeVisible()
    await save.tap()
    await expect(views.getByRole('link')).toHaveCount(4)
    await expect(views.getByText(long)).toBeVisible()
    await expectNoHorizontalOverflow(page.locator('html'))
    await page.reload()
    await expect(views.getByRole('link')).toHaveCount(4)
    await views.getByRole('link', { name: /July/ }).tap()
    await expect(page.getByLabel('Side', { exact: true })).toHaveValue('BUY')
  })
})

test('switches from assets to a holding with the keyboard on a narrow screen', async ({
  page,
  tabKey,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/dashboard')
  await signIn('analyst')
  const panel = page.getByRole('region', { name: 'AUD portfolio value' })
  const assets = panel.getByRole('button', { name: 'Assets' })
  const positions = panel.getByRole('button', { name: 'Positions' })
  const mix = panel.getByRole('list', { name: 'AUD share of portfolio value' })
  await expect(panel.getByText('$1,063.00')).toBeVisible()
  await expect(mix.getByText('42.3%')).toBeVisible()
  await expect(mix.getByText('57.7%')).toBeVisible()
  await expect(assets).toHaveAttribute('aria-pressed', 'true')
  await assets.focus()
  await page.keyboard.press(tabKey)
  await expect(positions).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(positions).toHaveAttribute('aria-pressed', 'true')
  await expect(mix.getByText('$450.00')).toBeVisible()
  await expect(mix.getByText('$613.00')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.keyboard.press(tabKey)
  await expect(mix.getByRole('link', { name: 'BHP' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/securities/BHP')
})

test('report actions and the overview stay in place while dashboard data arrives', async ({
  page,
  signIn,
}) => {
  await page.goto('/dashboard')
  await signIn()
  const overview = page.getByRole('region', { name: 'AUD portfolio value' })
  const reports = page.getByRole('link', { name: 'Portfolio reports' })
  const position = () =>
    reports.evaluate((node) => {
      const { x, y } = node.getBoundingClientRect()
      return [x, y]
    })
  await expect(overview).toBeVisible()
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    const resume = await Promise.all([
      holdNextRequest(page, '**/api/holdings?include_closed=true'),
      holdNextRequest(page, '**/api/dashboard/layout'),
      holdNextRequest(page, '**/api/watchlist/alerts?**'),
    ])
    const loading = page.getByRole('status').filter({ hasText: 'Loading dashboard…' })
    let before: number[]
    let top: number
    try {
      await page.reload()
      await expect(loading).toBeVisible()
      await expect(page.locator('main')).toHaveCSS('opacity', '1')
      before = await position()
      top = await loading.evaluate((node) => node.getBoundingClientRect().top)
    } finally {
      resume.forEach((release) => release())
    }
    await expect(overview).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Portfolio value over time' })).toBeVisible()
    expect(await position()).toEqual(before)
    expect(await overview.evaluate((node) => node.getBoundingClientRect().top)).toBe(top)
  }
})

test('keeps large currency amounts on one line on mobile', async ({ page, signIn }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.route('**/api/cash/balances', async (route) => {
    const [cash] = await (await route.fetch()).json()
    await route.fulfill({
      json: [{ ...cash, currency: 'USD', balance: '123456339.45', deposits: '123456726.45' }],
    })
  })
  await page.route('**/api/holdings?include_closed=true', async (route) => {
    const [holding] = await (await route.fetch()).json()
    await route.fulfill({ json: [{ ...holding, currency: 'USD', market_value: '450.00' }] })
  })
  await page.goto('/dashboard')
  await signIn()
  const panel = page.getByRole('region', { name: 'USD portfolio value' })
  await expect(panel.getByText('USD 123,456,789.45')).toBeVisible()
  const root = page.locator('html')
  const amounts = panel.locator('dd')
  await expect(amounts).toHaveCount(3)
  for (const size of ['100%', '150%']) {
    await root.evaluate((node, value) => {
      node.style.fontSize = value
    }, size)
    for (const amount of await amounts.all()) await expectIntactAmount(amount)
    await expectNoHorizontalOverflow(root)
  }
})

test('keeps a shared demo on the default dashboard', async ({ page, signIn }) => {
  await page.goto('/dashboard')
  await signIn()
  await expect(page.getByRole('heading', { name: 'Portfolio value over time' })).toBeVisible()
  await expect(controls(page).edit).toHaveCount(0)
  await expect(controls(page).views).toHaveCount(0)
})
