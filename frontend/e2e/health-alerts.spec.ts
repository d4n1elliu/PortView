import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

test('personal health settings follow the account and history tracks price checks', async ({
  page,
  request,
  stack,
}) => {
  const email = 'health@example.org'
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/account#health-alerts')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(stack.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL('/account#health-alerts')

  const settings = page.locator('#health-alerts')
  const stale = settings.getByLabel('Stale prices')
  const limit = settings.getByLabel('Drawdown limit (%)')
  await expect(stale).not.toBeChecked()
  await expect(limit).toHaveValue('10')
  await stale.check()
  await limit.fill('7.25')
  await settings.getByRole('button', { name: 'Save alert settings' }).click()
  await expect(settings.getByText('Health alert settings saved.')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)

  await expect(
    await request.post('/api/auth/login', { data: { email, password: stack.password } }),
  ).toBeOK()
  const saved = await request.get('/api/portfolio/health/preferences')
  await expect(saved).toBeOK()
  expect(await saved.json()).toMatchObject({
    drawdown_limit_pct: '7.25',
    email_kinds: ['stale_price'],
  })

  await settings.getByRole('link', { name: 'Health alert history' }).click()
  await expect(page).toHaveURL('/portfolio/alerts')
  const missing = page.getByRole('heading', { name: 'BHP · Missing price' })
  const active = page.getByRole('heading', { name: 'BHP · Stale price' })
  await expect(missing).toBeVisible()
  await expect(active).toBeVisible()
  await expect(page.getByText('Awaiting data')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Filters', exact: true }).press('Enter')
  await page.getByLabel('Issue type').selectOption('concentration')
  await expect(page.getByText('Awaiting data')).toBeVisible()
  await expect(active).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Active (1)' })).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(active).toBeVisible()
  await page.getByRole('button', { name: 'Resolved', exact: true }).click()
  await expect(missing).toBeVisible()
  await expect(active).toHaveCount(0)
  await page.getByRole('button', { name: /^Active/ }).click()
  await expect(active).toBeVisible()
  await expect(missing).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Check prices' })).toHaveAttribute(
    'href',
    '/securities/BHP',
  )

  await page.getByRole('link', { name: 'Back to dashboard' }).click()
  const health = page.getByRole('region', { name: 'Portfolio health' })
  await health.getByRole('button', { name: 'View alerts' }).click()
  await expect(health.getByLabel('Drawdown limit (%)')).toHaveValue('7.25')
  await health.getByRole('link', { name: 'Manage health alert emails' }).click()
  await expect(stale).toBeChecked()
  await stale.uncheck()
  await settings.getByRole('button', { name: 'Save alert settings' }).click()
  await expect(settings.getByText('Health alert settings saved.')).toBeVisible()
  await page.reload()
  await expect(stale).not.toBeChecked()
})
