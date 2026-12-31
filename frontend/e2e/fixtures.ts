import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { buffer } from 'node:stream/consumers'
import { expect, test as base, type Download, type Page } from '@playwright/test'

type SignIn = (account?: 'operations' | 'pm' | 'analyst', password?: string) => Promise<void>
type Email = { recipient: string; subject: string; text: string }
type Stack = {
  url: string
  password: string
  emailLink: (recipient: string, path: 'reset-password' | 'create-account') => Promise<string>
  emailSubjects: (recipient: string) => string[]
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

      function inbox(recipient: string) {
        return compose('exec', '-T', 'backend', 'cat', '/tmp/portview-inbox.jsonl')
          .split('\n')
          .filter(Boolean)
          .map((line): Email => JSON.parse(line))
          .filter((message) => message.recipient === recipient)
      }

      try {
        compose('up', '--build', '--wait', '--wait-timeout', '120')
        const url = 'http://localhost:' + port
        await provide({
          url,
          password,
          emailSubjects: (recipient) => inbox(recipient).map((message) => message.subject),
          async emailLink(recipient, path) {
            const prefix = url + '/' + path + '#token='
            let links: string[] = []
            // Assert the count so verification tokens stay out of failure reports.
            await expect
              .poll(() => {
                links = inbox(recipient)
                  .flatMap((message) => message.text.split('\n'))
                  .filter((line) => line.startsWith(prefix))
                return links.length
              })
              .toBe(1)
            return links[0]
          },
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

// A containerised browser may not share the test runner's filesystem.
export async function readDownload(file: Download) {
  return buffer(await file.createReadStream())
}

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
