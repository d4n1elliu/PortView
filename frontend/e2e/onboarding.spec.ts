import { checkAccessibility } from './accessibility.ts'
import { expect, test } from './fixtures.ts'

test.use({ trace: 'off', screenshot: 'off' })

const cash = '**/api/cash/balances'
const dismissal = '/api/dashboard/welcome/dismiss'

test('a personal account can retry dismissal and reopen the read-only guide', async ({
  page,
  stack,
}) => {
  const signIn = async () => {
    const data = { email: 'onboarding@example.org', password: stack.password }
    await expect(await page.request.post('/api/auth/login', { data })).toBeOK()
    await page.goto('/dashboard')
    await expect(page.getByRole('button', { name: 'Customise dashboard' })).toBeVisible()
  }
  await signIn()
  const welcome = page.getByRole('region', { name: 'Welcome to PortView' })
  const dismiss = welcome.getByRole('button', { name: 'Dismiss', exact: true })
  await page.route(dismissal, (route) => route.fulfill({ status: 503 }), { times: 1 })
  await dismiss.click()
  await expect(welcome.getByRole('alert')).toBeVisible()
  await dismiss.click()
  await expect(page.getByRole('status').filter({ hasText: 'Reopen' })).toBeFocused()
  await page.context().clearCookies()
  await signIn()
  await expect(welcome).toHaveCount(0)
  await page.getByRole('link', { name: /Account for/ }).click()
  await page.getByRole('link', { name: 'Getting started' }).click()
  await expect(page.getByText(/Ask Operations to add or correct/)).toBeVisible()
  const checks = page.getByRole('region', { name: 'Portfolio setup' })
  const funding = checks.getByRole('button', { name: /Opening cash/ })
  await funding.press('Enter')
  await expect(funding).toHaveAttribute('aria-expanded', 'true')
  await expect(checks.getByText('Transfers only')).toBeVisible()
  await expect(checks).not.toContainText('Record transfer')
  await expect(checks).not.toContainText('Record trade')
  await checkAccessibility(page)
  await page.getByRole('link', { name: 'Back to dashboard' }).click()
  await expect(page.getByRole('button', { name: 'Customise dashboard' })).toBeVisible()
  await page.keyboard.press('Control+k')
  const search = page.getByRole('dialog', { name: 'Search PortView' })
  await search.getByRole('combobox').fill('onboarding')
  await search.getByRole('option', { name: /Getting started/ }).click()
  await expect(page).toHaveURL('/getting-started')
  await expect(checks).toBeVisible()
  await expect(welcome).toHaveCount(0)
})

test('the guide resumes after sign-in and never reports progress from a failed check', async ({
  page,
  signIn,
}) => {
  await page.goto('/getting-started')
  await page.route(cash, (route) => route.fulfill({ status: 503 }), { times: 1 })
  await signIn('pm')
  await expect(page).toHaveURL('/getting-started')
  await expect(page.getByRole('alert')).toContainText('Could not check the portfolio')
  await expect(page.getByText(/of 3 complete/)).toHaveCount(0)
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('2 of 3 complete')).toBeVisible()
  const progress = page.getByRole('progressbar', { name: 'Setup checks completed' })
  await expect(progress).toHaveAttribute('aria-valuenow', '2')
  await expect(page.getByText('Next up · Market prices')).toBeVisible()
  await expect(page.getByText(/ask Operations to check the ticker/)).toBeVisible()
  await page.getByRole('button', { name: 'Refresh checks' }).click()
  await expect(page.getByRole('link', { name: 'Open Holdings' })).toBeVisible()
})
