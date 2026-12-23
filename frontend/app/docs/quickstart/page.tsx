import type { Metadata } from 'next'
import Link from 'next/link'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CodeBlock, CodeCard } from '../CodeCard'

export const metadata: Metadata = { title: 'Quickstart — FillScore Docs' }

const EXAMPLES = [
  { id: 'curl', title: 'curl', file: 'quickstart.sh' },
  { id: 'typescript', title: 'TypeScript', file: 'quickstart.ts' },
  { id: 'python', title: 'Python', file: 'quickstart.py' },
] as const

/** The three programs below are the files in app/docs/quickstart/examples; the e2e test quickstart.spec.ts runs those same files against the local server with a real key. */
export default function Quickstart() {
  const dir = join(process.cwd(), 'app/docs/quickstart/examples')
  return (
    <div className="d-prose">
      <h1>Quickstart</h1>
      <p>
        Read your own measured orders with a personal API key. The key can only read, only the data of the scopes ticked when it was made, and only your own account.
        Every route is listed in the <Link href="/docs/api">API reference</Link>.
      </p>

      <h2 id="make-a-key">1. Make a key</h2>
      <p>
        In <Link href="/app/settings?section=api-keys">Settings, API keys</Link>, give the key a name, tick the scopes it needs
        (orders and score are ticked by default) and copy it. It is shown once. The examples below read the order summary, which needs the orders scope.
      </p>

      <h2 id="set-two-variables">2. Set two variables</h2>
      <CodeBlock title="Shell" code={'export FILLSCORE_API_URL=https://fillscore-api.onrender.com\nexport FILLSCORE_API_KEY=fsk_...'} />

      <h2 id="call-the-api">3. Call the API</h2>
      <CodeCard files={EXAMPLES.map((e) => ({ ...e, code: readFileSync(join(dir, e.file), 'utf8') }))} />

      <h2 id="what-comes-back">What comes back</h2>
      <p>JSON about past orders. A figure that could not be measured is absent or marked as insufficient data; nothing is estimated.</p>
      <p>
        Each answer to a request made with a key carries <code>X-RateLimit-Limit</code>, <code>X-RateLimit-Remaining</code> and{' '}
        <code>X-RateLimit-Reset</code> (the epoch second the window ends). A key may make 60 requests a minute; over that the answer is 429 with <code>Retry-After</code>.
      </p>
      <p>
        A route outside the key&apos;s scopes answers 403 with <code>api_key_scope</code> and the scope it needs. The last 100 requests of each key are listed under it in Settings.
      </p>
    </div>
  )
}
