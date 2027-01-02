import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, holdNextRequest, test } from './fixtures.ts'

test.use({ portfolio: 'research', trace: 'off', screenshot: 'off', reducedMotion: 'reduce' })

const note = 'BHP: iron ore outlook'

test('the assistant shows its development status without opening chat', async ({
  page,
  signIn,
}) => {
  const requests: string[] = []
  await page.route('**/api/ai/**', (route) => {
    requests.push(new URL(route.request().url()).pathname)
    return route.abort()
  })
  await page.goto('/research')
  await signIn('analyst')
  await page.getByRole('button', { name: 'Search PortView' }).click()
  await page.getByRole('dialog').getByRole('combobox').fill('assistant')
  const result = page.getByRole('option', { name: /Assistant/ })
  await expect(result).toContainText('Work in progress')
  await result.click()

  await expect(page).toHaveURL('/assistant')
  const main = page.getByRole('main')
  const title = main.getByRole('heading', { level: 1, name: 'Portfolio assistant' })
  await expect(title).toHaveAccessibleDescription('Work in progress')
  await expect(main.getByText('Work in progress')).toBeVisible()
  await expect(main.getByRole('textbox')).toHaveCount(0)
  await expect(main.getByRole('link', { name: 'Back to dashboard' })).toHaveAttribute(
    'href',
    '/dashboard',
  )
  await checkAccessibility(page)
  await page.setViewportSize({ width: 320, height: 700 })
  await expectNoHorizontalOverflow(page.locator('html'))
  await main.getByRole('link', { name: 'Browse research' }).click()
  await expect(page.getByRole('link', { name: note })).toBeVisible()
  expect(requests).toEqual([])
})

test('analysts can find a passage and return to the same result', async ({ page, signIn }) => {
  await page.goto('/research')
  const release = await holdNextRequest(page, '**/api/research/library?**')
  const formats = page.getByRole('group', { name: 'Filter by file type' })
  const all = formats.getByRole('button', { name: /All formats/ })
  try {
    await signIn('analyst')
    await expect(formats).toHaveAttribute('aria-busy', 'true')
    await expect(all).toBeDisabled()
    await expect(all).toHaveAccessibleName('All formats')
  } finally {
    release()
  }
  await expect(all).toBeEnabled()
  await expect(formats).toHaveAttribute('aria-busy', 'false')
  const table = page.getByRole('table', { name: 'Research documents' })
  const search = page.getByRole('searchbox', { name: 'Search research' })
  await expect(table.getByRole('link', { name: note })).toBeVisible()
  await table.getByRole('button', { name: 'Title' }).click()
  await page.getByRole('combobox', { name: 'Ticker' }).selectOption('BHP')
  await search.fill('copper')
  const passage = table.getByRole('link', { name: 'View passage 2 in ' + note })
  await expect(passage).toBeVisible()
  await expect(table.locator('mark').first()).toHaveText(/copper/i)
  await expect(table.getByRole('row')).toHaveCount(2)
  await checkAccessibility(page)
  const results = page.url()
  await passage.press('Enter')
  await expect(page).toHaveURL(/\/research\/\d+#chunk-2$/)
  await expect(page).toHaveTitle('Research document | PortView')
  await expect(page.locator('#chunk-2')).toBeFocused()
  await expect(page.locator('#chunk-2')).toContainText('smelter maintenance')
  await page.getByRole('button', { name: 'Source', exact: true }).click()
  await expect(page.locator('#chunk-2')).toContainText('## Copper')
  await page.getByRole('button', { name: 'Read', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Find in document' }).fill('Pilbara')
  await expect(page.getByRole('list', { name: 'Passages' }).locator('mark')).toHaveText('Pilbara')
  await page.getByRole('button', { name: 'Clear search' }).click()
  await page.getByRole('combobox', { name: 'Jump to passage' }).selectOption('1')
  await expect(page.locator('#chunk-1')).toBeFocused()
  await checkAccessibility(page)
  await page.getByRole('link', { name: 'Back to library' }).click()
  await expect(page).toHaveURL(results)
  await expect(page).toHaveTitle('Research | PortView')
  await expect(passage).toBeFocused()
  await expect(search).toHaveValue('copper')
  await expect(page.getByRole('combobox', { name: 'Ticker' })).toHaveValue('BHP')
  await expect(table.getByRole('columnheader', { name: 'Title' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
})

test('mobile portfolio managers can filter and sort without upload access', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/research?ticker=BHP&format=md')
  await signIn('pm')
  const cards = page.getByRole('list', { name: 'Research documents' })
  await expect(cards.getByRole('link', { name: note })).toBeVisible()
  await expect(page.getByText('Read only', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Upload research' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Markdown/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: /Filters and sort/ }).click()
  await expect(page.getByRole('combobox', { name: 'Ticker' })).toHaveValue('BHP')
  await page.getByRole('combobox', { name: 'Sort by' }).selectOption('title')
  await page.getByLabel('To', { exact: true }).fill('2024-01-01')
  await expect(page.getByText('No documents match these filters.')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('searchbox', { name: 'Search research' })).toBeFocused()
  await expect(cards.getByRole('link', { name: note })).toBeVisible()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  const table = page.getByRole('table', { name: 'Research documents' })
  await expect(table.getByRole('columnheader', { name: 'Title' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
  await expectNoHorizontalOverflow(page.locator('html'))
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await cards.getByRole('link', { name: note }).click()
  await expect(page.getByRole('heading', { name: note, level: 1 })).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
})

test('Operations can validate, upload and search a note without creating duplicates', async ({
  page,
  signIn,
}) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/research?ticker=BHP')
  await signIn()
  const upload = page.getByRole('button', { name: 'Upload research' })
  const dialog = page.getByRole('dialog')
  const save = dialog.getByRole('button', { name: 'Upload document' })
  const title = 'Fieldwork update'
  const file = {
    name: 'site-visit_notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('The fictional railway now runs on electricity.'),
  }
  await upload.press('Enter')
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('Choose a file')
  await expect(dialog.getByLabel('Research file')).toHaveAccessibleDescription(
    /sample documents only.*Anyone on your team.*PDF, Markdown/,
  )
  await dialog.getByLabel('Research file').setInputFiles(file)
  await expect(dialog.getByLabel('Title')).toHaveValue('site visit notes')
  await dialog.getByLabel('Title').fill(title)
  await expect(dialog.getByRole('combobox', { name: 'Ticker' })).toHaveValue('BHP')
  await dialog.getByLabel('Document date').fill('2025-01-17')
  await expectNoHorizontalOverflow(dialog)
  await checkAccessibility(page)
  await save.click()
  await expect(dialog).toHaveCount(0)
  await expect(upload).toBeFocused()
  await expect(page.getByRole('status').getByRole('link', { name: title })).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click()
  await page.getByRole('button', { name: /Plain text/ }).click()
  await page.getByRole('searchbox', { name: 'Search research' }).fill('railway')
  const match = page.getByRole('link', { name: 'View passage 1 in ' + title })
  await expect(match).toBeVisible()
  await upload.click()
  await dialog.getByLabel('Research file').setInputFiles(file)
  await dialog.getByLabel('Document date').fill('2025-01-17')
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('already uploaded')
  await page.keyboard.press('Escape')
  await expect(upload).toBeFocused()
  await expect(match).toHaveCount(1)
})

test('a shared citation survives sign-in and a missing passage remains readable', async ({
  page,
  signIn,
}) => {
  await page.goto('/research')
  await signIn()
  await page.getByRole('link', { name: note, exact: true }).click()
  await page.getByRole('link', { name: 'Passage 2', exact: true }).click()
  await expect(page).toHaveURL(/\/research\/\d+#chunk-2$/)
  const link = page.url()
  await page.context().clearCookies()
  await page.goto('about:blank')
  await page.goto(link)
  await signIn('pm')
  await expect(page.locator('#chunk-2')).toBeFocused()
  await page.goto(link.replace('#chunk-2', '#chunk-999'))
  await expect(page.getByText(/This passage could not be found/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Passage 1', exact: true })).toBeVisible()
})

test('a security links to its research and results stay readable during refresh', async ({
  page,
  signIn,
}) => {
  await page.goto('/research')
  await signIn('analyst')
  await page
    .getByRole('table', { name: 'Research documents' })
    .getByRole('link', { name: 'BHP', exact: true })
    .first()
    .click()
  await expect(page).toHaveURL(/\/securities\/BHP$/)
  await expect(page.getByRole('link', { name: note, exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Browse BHP research' }).click()
  await expect(page.getByRole('combobox', { name: 'Ticker' })).toHaveValue('BHP')
  const library = page.getByRole('region', { name: 'Library' })
  const result = library.getByRole('link', { name: note, exact: true })
  await expect(result).toBeVisible()
  const resume = await holdNextRequest(page, '**/api/research/library?**')
  try {
    await page.getByRole('button', { name: 'Refresh library' }).click()
    await expect(library).toHaveAttribute('aria-busy', 'true')
    await expect(library.getByText('Updating…')).toBeVisible()
    await expect(result).toBeVisible()
    await checkAccessibility(page)
  } finally {
    resume()
  }
  await expect(library).toHaveAttribute('aria-busy', 'false')
  await expect(result).toBeVisible()
})
