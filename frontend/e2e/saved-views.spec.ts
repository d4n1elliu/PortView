import type { Page } from '@playwright/test'
import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).not.toHaveURL('/login')
}

async function saveCurrent(page: Page, name: string) {
  await page.getByRole('button', { name: 'Saved views' }).click()
  await page.getByRole('button', { name: 'Save current view' }).click()
  const field = page.getByLabel('View name')
  await expect(field).toBeFocused()
  await field.fill(name)
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Save view', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Exit view' })).toBeVisible()
  await expect(page.getByText(name, { exact: true })).toBeVisible()
  return page.url()
}

test('holdings views survive another sign-in, support edits and stay private', async ({
  page,
  stack,
  browser,
}) => {
  const account = 'views@example.org'
  const name = 'March materials'
  await page.goto('/holdings')
  await signIn(page, account, stack.password)
  const search = page.getByLabel('Search by ticker or name')
  await search.fill('BHP')
  await page.getByLabel('Sector', { exact: true }).selectOption('Materials')
  await page.getByLabel('Asset class', { exact: true }).selectOption('Equity')
  await page.getByLabel('As at', { exact: true }).fill('2025-03-31')
  const value = page.getByRole('columnheader', { name: 'Market value' })
  await value.getByRole('button').click()
  await value.getByRole('button').click()
  const columns = page.getByRole('button', { name: 'Columns', exact: true })
  await columns.click()
  await page.getByRole('checkbox', { name: 'Cost basis' }).uncheck()
  await page.getByRole('button', { name: 'Apply columns' }).click()
  await expect(columns).toBeFocused()
  const url = await saveCurrent(page, name)
  expect(new URL(url).search).toMatch(/^\?view=[a-f0-9-]{36}$/)
  await expect(value).toHaveAttribute('aria-sort', 'descending')
  await expect(page.getByText('Modified', { exact: true })).toHaveCount(0)
  const cost = page.getByRole('columnheader', { name: 'Cost basis' })
  await expect(cost).toHaveCount(0)
  await columns.click()
  await page.getByRole('button', { name: 'Show all' }).click()
  await page.getByRole('button', { name: 'Apply columns' }).click()
  await expect(cost).toBeVisible()
  await expect(page.getByText('Modified', { exact: true })).toBeVisible()
  await search.fill('ABC')
  await page.getByRole('link', { name: 'Reset', exact: true }).click()
  await expect(search).toHaveValue('BHP')
  await expect(value).toBeVisible()
  await expect(cost).toHaveCount(0)

  const second = await browser.newPage({ baseURL: stack.url })
  try {
    await second.goto(url)
    await signIn(second, account, stack.password)
    await expect(second).toHaveURL(url)
    await expect(second.getByLabel('As at', { exact: true })).toHaveValue('2025-03-31')
    await expect(second.getByLabel('Sector', { exact: true })).toHaveValue('Materials')
    await expect(second.getByLabel('Asset class', { exact: true })).toHaveValue('Equity')
    await expect(second.getByRole('columnheader', { name: 'Market value' })).toHaveAttribute(
      'aria-sort',
      'descending',
    )
    await expect(second.getByRole('columnheader', { name: 'Cost basis' })).toHaveCount(0)
    await second.getByLabel('Search by ticker or name').fill('')
    await second.getByRole('button', { name: 'Saved views' }).click()
    await second.getByRole('button', { name: 'Update view' }).click()
    await second.getByLabel('View name').fill('Materials review')
    await second.getByRole('button', { name: 'Save changes' }).click()
    await expect(second.getByText('Materials review', { exact: true })).toBeVisible()
    await expect(second).toHaveURL(url)
    await second.context().clearCookies()
    await second.goto(url)
    await signIn(second, 'trades.views@example.org', stack.password)
    await expect(second.getByText(/unavailable for this page or account/)).toBeVisible()
    await expect(second.getByText('Materials review')).toHaveCount(0)
    await expect(second.getByRole('table')).toHaveCount(0)
  } finally {
    await second.close()
  }

  const menu = page.getByRole('button', { name: 'Saved views' })
  await menu.click()
  await expect(page.getByText(/changed elsewhere/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Update view' })).toHaveCount(0)
  await page.getByRole('link', { name: /Open Materials review/ }).click()
  await expect(search).toHaveValue('')
  await page.getByRole('link', { name: 'Exit view' }).click()
  await expect(page).toHaveURL('/holdings')
  await page.getByRole('button', { name: 'Search PortView' }).click()
  await page.getByRole('dialog').getByRole('combobox').fill('materials review')
  await page.getByRole('option', { name: /Materials review/ }).click()
  await expect(page).toHaveURL(url)
  await expect(page.getByLabel('Sector', { exact: true })).toHaveValue('Materials')
  await menu.click()
  await page.getByRole('button', { name: 'Delete Materials review' }).click()
  await page.getByRole('button', { name: 'Delete view', exact: true }).click()
  await expect(page).toHaveURL('/holdings')
  await page.goto(url)
  await page.getByRole('link', { name: 'Open Holdings without this view' }).click()
  await expect(page.getByRole('table', { name: 'Portfolio positions' })).toBeVisible()
})

test.describe('mobile saved views', () => {
  test.use({ viewport: { width: 320, height: 600 }, isMobile: true, hasTouch: true })
  test('trade views restore filters and sorting and can be copied without editing a trade', async ({
    page,
    stack,
  }) => {
    const name = 'Buys in January'
    const writes: string[] = []
    await page.goto('/trades')
    await signIn(page, 'trades.views@example.org', stack.password)
    page.on('request', (request) => {
      if (request.method() !== 'GET' && request.url().includes('/api/trades'))
        writes.push(request.method())
    })
    await page.getByRole('button', { name: 'Filters and sort' }).tap()
    const ticker = page.getByLabel('Ticker', { exact: true })
    const side = page.getByLabel('Side', { exact: true })
    await ticker.selectOption('BHP')
    await side.selectOption('BUY')
    await page.getByLabel('From', { exact: true }).fill('2025-01-01')
    await page.getByLabel('To', { exact: true }).fill('2025-01-31')
    await page.getByRole('button', { name: 'Table', exact: true }).tap()
    const fees = page.getByRole('columnheader', { name: 'Fees' })
    await fees.getByRole('button').tap()
    const url = await saveCurrent(page, name)
    await page.reload()
    await expect(ticker).toHaveValue('BHP')
    await expect(side).toHaveValue('BUY')
    await expect(page.getByLabel('From', { exact: true })).toHaveValue('2025-01-01')
    await expect(page.getByLabel('To', { exact: true })).toHaveValue('2025-01-31')
    await expect(page.getByLabel('Sort by')).toHaveValue('fees')
    await page.getByRole('button', { name: 'Table', exact: true }).tap()
    await expect(fees).toHaveAttribute('aria-sort', 'ascending')
    await expectNoHorizontalOverflow(page.locator('html'))
    await side.selectOption('SELL')
    await expect(page.getByText('Modified', { exact: true })).toBeVisible()
    const menu = page.getByRole('button', { name: 'Saved views' })
    await menu.tap()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('link', { name: /Open Buys/ })).toBeVisible()
    await expectNoHorizontalOverflow(dialog)
    await checkAccessibility(page)
    await dialog.getByRole('button', { name: 'Save as new' }).tap()
    await dialog.getByLabel('View name').fill('BUYS IN JANUARY')
    const save = dialog.getByRole('button', { name: 'Save view', exact: true })
    await save.tap()
    await expect(dialog.getByRole('alert')).toContainText('already have a view')
    const longName = 'January sales and brokerage fees for the materials portfolio'
    await dialog.getByLabel('View name').fill(longName)
    await save.tap()
    await expect(page.getByText(longName)).toBeVisible()
    await expectNoHorizontalOverflow(page.locator('html'))
    await expect(page).not.toHaveURL(url)
    await expect(side).toHaveValue('SELL')
    await menu.tap()
    await dialog.getByRole('link', { name: /Open Buys/ }).tap()
    await expect(page).toHaveURL(url)
    await expect(side).toHaveValue('BUY')
    expect(writes).toEqual([])
  })
})

test('shared demos can use filters, but cannot save private views', async ({ page, signIn }) => {
  await page.goto('/holdings')
  await signIn()
  await page.getByRole('button', { name: 'Saved views' }).click()
  await expect(page.getByText(/available on personal accounts/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save current view' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Saved views' })).toBeFocused()
  await page.goto('/holdings?view=1cdedcf7-9c24-4a51-8cbe-e0de1385ac8a')
  await expect(page.getByText(/unavailable for this page or account/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
})

test('retries a bookmark without displaying unfiltered data or dropping an old sector', async ({
  page,
  stack,
}) => {
  await page.goto('/holdings')
  await signIn(page, 'views@example.org', stack.password)
  const sector = 'Retired sector ' + 'W'.repeat(85)
  const created = await page.request.post('/api/saved-views', {
    data: {
      name: 'Historical review',
      settings: {
        page: 'holdings',
        sector,
        as_of: '2025-03-31',
        show_closed: true,
        sort: 'quantity',
        direction: 'descending',
      },
    },
  })
  await expect(created).toBeOK()
  const { id, revision } = await created.json()
  const endpoint = '/api/saved-views/' + id
  await page.route('**' + endpoint, (route) => route.fulfill({ status: 503 }), { times: 1 })
  await page.goto('/holdings?view=' + id)
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('No positions match the search and filters.')).toBeVisible()
  await expect(page.getByLabel('Sector', { exact: true })).toHaveValue(sector)
  await expect(page.getByRole('checkbox', { name: /Show closed positions/ })).toBeChecked()
  await expectNoHorizontalOverflow(page.locator('html'))
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('columnheader', { name: 'Quantity' })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
  await page.route('**/api/saved-views', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await page.getByRole('button', { name: 'Saved views' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Try again' }).click()
  await expect(dialog.getByRole('button', { name: 'Update view' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Sector', { exact: true })).toHaveValue('')
  await page.goto('/trades?view=' + id + '&record=BHP')
  await expect(page.getByText(/unavailable for this page or account/)).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goto('/holdings?view=' + id)
  await expect(page.getByText('Historical review', { exact: true })).toBeVisible()
  await expect(await page.request.delete(endpoint + '?revision=' + revision)).toBeOK()
  await page.getByRole('button', { name: 'Saved views' }).click()
  await expect(dialog.getByText(/was deleted elsewhere/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Update view' })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Save as new' })).toBeEnabled()
})
