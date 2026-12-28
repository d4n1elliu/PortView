import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { expect, test as base, type Page } from '@playwright/test'

type SignIn = (account?: 'operations' | 'pm' | 'analyst', password?: string) => Promise<void>
type Stack = {
  url: string
  password: string
  inbox: (type?: 'reset' | 'signup') => string
  backendLogs: () => string
}

type Portfolio = 'standard' | 'empty' | 'review' | 'research' | 'history' | 'catalogue'

export const test = base.extend<
  { signIn: SignIn; tabKey: string },
  { stack: Stack; portfolio: Portfolio }
>({
  portfolio: ['standard', { scope: 'worker', option: true }],
  stack: [
    async ({ browserName, portfolio }, provide, worker) => {
      const port = 4173 + worker.parallelIndex
      const project = `portview-e2e-${browserName}-${randomUUID()}`
      const password = randomUUID()
      const env = {
        ...process.env,
        COMPOSE_DISABLE_ENV_FILE: '1',
        E2E_PORT: String(port),
        E2E_PORTFOLIO: portfolio,
        E2E_RESEARCH: String(portfolio === 'research'),
        E2E_PASSWORD: password,
        E2E_JWT_SECRET: randomUUID(),
      }
      function compose(...args: string[]) {
        return execFileSync(
          'docker',
          ['compose', '-p', project, '-f', '../../docker-compose.e2e.yml', ...args],
          {
            cwd: import.meta.dirname,
            env,
            encoding: 'utf8',
            stdio: ['exec', 'logs'].includes(args[0]) ? 'pipe' : 'inherit',
          },
        )
      }

      try {
        compose('up', '--build', '--wait', '--wait-timeout', '120')
        await provide({
          url: 'http://localhost:' + port,
          password,
          inbox: (type = 'reset') =>
            compose('exec', '-T', 'backend', 'cat', '/tmp/' + type + '-email'),
          backendLogs: () =>
            compose('logs', '--no-log-prefix', '--no-color', '--tail', '100', 'backend'),
        })
      } catch (error) {
        process.stderr.write(compose('logs', '--tail', '60'))
        throw error
      } finally {
        compose('down', '--volumes', '--rmi', 'local')
      }
    },
    { scope: 'worker', timeout: 600_000 },
  ],

  baseURL: async ({ stack }, provide) => provide(stack.url),

  tabKey: async ({ browserName }, provide) => {
    // macOS WebKit uses Option-Tab to include links and buttons.
    await provide(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab')
  },

  signIn: async ({ page, stack }, provide) => {
    await provide(async (account = 'operations', password = stack.password) => {
      await page.getByLabel('Email').fill(account + '@example.com')
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page).not.toHaveURL('/login')
    })
  },
})

export async function holdNextRequest(page: Page, url: string) {
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    url,
    async (route) => {
      await pending
      await route.continue()
    },
    { times: 1 },
  )
  return release
}

export { expect }
