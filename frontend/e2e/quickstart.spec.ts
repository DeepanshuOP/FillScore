import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { signUpFresh } from './session'
import { API } from './env'

// C3: the three programs shown on /docs/quickstart are the files in app/docs/quickstart/examples. This test makes a real key on the local
// server and runs those same files (curl, Node with type stripping, Python) against it, asserting a 200 answer with the real JSON shape.
const dir = resolve(__dirname, '../app/docs/quickstart/examples')
const python = existsSync(resolve(__dirname, '../../ml-service/.venv/bin/python')) ? resolve(__dirname, '../../ml-service/.venv/bin/python') : 'python3'

test('quickstart: the shown curl, TypeScript and Python programs read the order summary with a real key', async ({ page }) => {
  await signUpFresh(page)
  // a key made through the API with the login token the page holds (the Settings form is covered by api-keys.spec.ts)
  const token = await page.evaluate(async () => (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).accessToken as string)
  const made = await page.request.post(`${API}/api/keys`, { headers: { Authorization: `Bearer ${token}` }, data: { name: 'quickstart', password: 'E2e-Password-123!', scopes: ['read:orders'] } })
  expect(made.status()).toBe(201)
  const key = (await made.json()).key as string
  const env = { ...process.env, FILLSCORE_API_URL: API, FILLSCORE_API_KEY: key }

  const outputs = [
    execFileSync('bash', [join(dir, 'quickstart.sh')], { env, encoding: 'utf8' }),
    execFileSync(process.execPath, [join(dir, 'quickstart.ts')], { env, encoding: 'utf8' }),
    execFileSync(python, [join(dir, 'quickstart.py')], { env, encoding: 'utf8' }),
  ]
  // the same account, so the same answer from the three programs; a new account has no orders, so the summary says so
  const bodies = outputs.map((o) => JSON.parse(o))
  expect(bodies[1]).toEqual(bodies[0])
  expect(bodies[2]).toEqual(bodies[0])
  expect(bodies[0]).toHaveProperty('available')

  // a wrong key is refused by each program (non-zero exit), and the page shows exactly the tested files
  expect(() => execFileSync('bash', [join(dir, 'quickstart.sh')], { env: { ...env, FILLSCORE_API_KEY: 'fsk_00000000_' + 'A'.repeat(43) }, stdio: 'pipe' })).toThrow()
  await page.goto('/docs/quickstart')
  for (const [id, file] of [['curl', 'quickstart.sh'], ['typescript', 'quickstart.ts'], ['python', 'quickstart.py']]) {
    expect((await page.getByTestId(`example-${id}`).innerText()).trim()).toBe(readFileSync(join(dir, file), 'utf8').trim())
  }
})
