import { checkAccessibility, expectNoHorizontalOverflow } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

test('bell settings follow the account while the inbox, security events and email settings stay available', async ({
  page,
  request,
  stack,
}) => {
  const email = 'preferences@example.org'
  const bell = page.getByRole('button', { name: /^Notifications/ })
  const health = page.getByRole('combobox', { name: 'Portfolio health' })
  const reports = page.getByRole('combobox', { name: 'Reports' })
  const save = page.getByRole('button', { name: 'Save preferences' })
  const emailSettings = page.locator('summary').filter({ hasText: 'Email preferences' })
  const stale = page.getByLabel('Stale prices')

  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/notifications/preferences')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(stack.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL('/notifications/preferences')
  await expect(bell).toHaveAccessibleName('Notifications, 4 unread')
  await expect(save).toBeDisabled()
  await expect(page.getByText('Always on')).toBeVisible()
  await health.selectOption('pause_8h')
  await reports.selectOption('mute')
  await expectNoHorizontalOverflow(page.locator('html'))
  await save.press('Enter')
  await expect(page.getByText('Bell preferences saved.')).toBeVisible()
  await expect(health).toHaveValue('paused')
  await expect(bell).toHaveAccessibleName('Notifications, 1 unread in bell, 4 in inbox')
  await checkAccessibility(page)

  await bell.press('Enter')
  const preview = page.getByRole('list', { name: 'Recent notifications' })
  await expect(preview.getByRole('listitem')).toHaveCount(1)
  await expect(preview.getByText('Sign-in from a new browser')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await page.getByRole('link', { name: 'View all notifications' }).click()
  const history = page.getByRole('list', { name: 'Notification history' })
  await expect(history.getByRole('listitem')).toHaveCount(4)
  await expect(page.getByText(/The bell skips Portfolio health and Reports/)).toBeVisible()
  await page.getByRole('link', { name: 'Notification preferences' }).click()
  await expect(health).toHaveValue('paused')
  await expect(reports).toHaveValue('mute')
  await emailSettings.press('Enter')
  await expect(stale).toBeVisible()
  await expect(stale).not.toBeChecked()
  await stale.check()
  await page.getByRole('button', { name: 'Save alert settings' }).click()
  await expect(page.getByText('Health alert settings saved.')).toBeVisible()
  await expectNoHorizontalOverflow(page.locator('html'))
  await checkAccessibility(page)

  await expect(
    await request.post('/api/auth/login', { data: { email, password: stack.password } }),
  ).toBeOK()
  const settings = await request.get('/api/notifications/preferences')
  await expect(settings).toBeOK()
  expect((await settings.json()).muted).toEqual([
    { category: 'health', muted_until: expect.any(String) },
    { category: 'reports', muted_until: null },
  ])
  await expect(
    await request.patch('/api/notifications/preferences', {
      data: { changes: { health: 'resume' } },
    }),
  ).toBeOK()

  await page.setViewportSize({ width: 1280, height: 820 })
  await page.reload()
  await expect(health).toHaveValue('resume')
  await expect(reports).toHaveValue('mute')
  await expect(bell).toHaveAccessibleName('Notifications, 5 unread in bell, 5 in inbox')
  await page.getByRole('button', { name: 'Show all in bell' }).click()
  await save.click()
  await expect(bell).toHaveAccessibleName('Notifications, 5 unread')
  await expect(page.getByText('Show all in bell')).toHaveCount(0)
  await checkAccessibility(page)
  await bell.click()
  await page.getByRole('link', { name: 'Preferences', exact: true }).click()
  await expect(preview).toHaveCount(0)
  await emailSettings.click()
  await expect(stale).toBeChecked()
  expect((await (await request.get('/api/notifications/preferences')).json()).muted).toEqual([])
})
